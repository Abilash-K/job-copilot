-- Phase 1: dedupe columns, inbox view, applied lock, mark_applied RPC.

alter table public.jobs
  add column pair_key text,                 -- norm(company)|norm(title)  (scrape_state pair identity)
  add column company_norm text,             -- normalised company (cross-source matching)
  add column skip_kind text check (skip_kind in ('filtered','excluded'));
create index jobs_user_pair_idx on public.jobs (user_id, pair_key);
create index jobs_user_company_norm_idx on public.jobs (user_id, company_norm);

alter table public.scores add column keywords text[];

-- ---------- Applied lock (spec 6.3), enforced in the database too ----------
-- Once applied (or later in the funnel) a job can only move within the funnel, never back to the inbox.
create or replace function public.enforce_applied_lock() returns trigger
language plpgsql as $$
begin
  if old.status in ('applied','interview','offer','rejected','withdrawn')
     and new.status not in ('applied','interview','offer','rejected','withdrawn') then
    raise exception 'job % is locked in status %; it cannot return to %', old.id, old.status, new.status
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger jobs_applied_lock before update of status on public.jobs
  for each row execute function public.enforce_applied_lock();

-- ---------- Card view: job + latest triage score + every source it was seen on ----------
create or replace view public.job_cards with (security_invoker = true) as
select j.id, j.user_id, j.title, j.company, j.location, j.work_mode, j.url, j.posted_at, j.deadline,
       j.employment_type, j.first_seen, j.last_seen, j.status, j.status_reason, j.skip_kind, j.guard_flag,
       s.overall, s.verdict, s.technical, s.experience, s.behavioral, s.career,
       s.strengths, s.gaps, s.keyword_coverage, s.created_at as scored_at,
       coalesce((select array_agg(distinct js.source) from public.job_sources js where js.job_id = j.id), '{}') as sources,
       a.applied_at, a.channel, a.follow_up_on
from public.jobs j
left join lateral (
  select * from public.scores sc where sc.job_id = j.id and sc.kind = 'triage' order by sc.created_at desc limit 1
) s on true
left join public.applications a on a.job_id = j.id;

-- ---------- Mark as applied: one atomic call from the UI ----------
create or replace function public.mark_applied(
  p_job_id uuid, p_applied_at timestamptz default now(), p_channel text default null,
  p_notes text default null, p_follow_up_on date default null
) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.applications (job_id, user_id, applied_at, channel, notes, follow_up_on)
  values (p_job_id, auth.uid(), p_applied_at, p_channel, p_notes,
          coalesce(p_follow_up_on, (p_applied_at + interval '7 days')::date))
  on conflict (job_id) do update
    set applied_at = excluded.applied_at, channel = excluded.channel,
        notes = excluded.notes, follow_up_on = excluded.follow_up_on;
  update public.jobs set status = 'applied'
   where id = p_job_id and status not in ('applied','interview','offer','rejected','withdrawn');
  if not found and not exists (select 1 from public.jobs where id = p_job_id) then
    raise exception 'job not found';
  end if;
end $$;
grant execute on function public.mark_applied to authenticated;
