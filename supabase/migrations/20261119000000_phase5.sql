-- Phase 5: polish. Screening stage, status history (weekly funnel), follow-up reminders.

-- ---------- "Screening" stage: applications → screens → interviews (spec 13, Phase 5) ----------
alter type public.job_status add value if not exists 'screening' after 'applied';

-- The applied lock (spec 6.3) now includes the new stage.
create or replace function public.enforce_applied_lock() returns trigger
language plpgsql as $$
begin
  if old.status::text in ('applied','screening','interview','offer','rejected','withdrawn')
     and new.status::text not in ('applied','screening','interview','offer','rejected','withdrawn') then
    raise exception 'job % is locked in status %; it cannot return to %', old.id, old.status, new.status
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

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
   where id = p_job_id
     and status::text not in ('applied','screening','interview','offer','rejected','withdrawn');
  if not found and not exists (select 1 from public.jobs where id = p_job_id) then
    raise exception 'job not found';
  end if;
end $$;

-- ---------- Status history: when each job reached each funnel stage ----------
create table public.status_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  job_id uuid not null references public.jobs on delete cascade,
  from_status text,
  to_status text not null,
  at timestamptz not null default now()
);
create index status_events_user_at_idx on public.status_events (user_id, at desc);
alter table public.status_events enable row level security;
alter table public.status_events force row level security;
create policy owner_read on public.status_events for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.log_status_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status
     and new.status::text in ('applied','screening','interview','offer','rejected','withdrawn') then
    insert into public.status_events (user_id, job_id, from_status, to_status)
    values (new.user_id, new.id, old.status::text, new.status::text);
  end if;
  return new;
end $$;
create trigger jobs_status_events after update of status on public.jobs
  for each row execute function public.log_status_event();

-- Backfill: every existing application counts as applied on its applied_at; later stages at last_seen
-- (best effort: the real date wasn't recorded before this migration).
insert into public.status_events (user_id, job_id, from_status, to_status, at)
select a.user_id, a.job_id, null, 'applied', a.applied_at
from public.applications a where a.applied_at is not null;
insert into public.status_events (user_id, job_id, from_status, to_status, at)
select j.user_id, j.id, 'applied', j.status::text, greatest(j.last_seen, a.applied_at)
from public.jobs j join public.applications a on a.job_id = j.id
where j.status::text in ('interview','offer','rejected','withdrawn');

-- ---------- Follow-up reminders (7 days after applying, then every 7 days until answered) ----------
alter table public.applications
  add column followed_up_at timestamptz,
  add column follow_up_count int not null default 0;

-- Record a follow-up and set the next reminder (null = stop reminding).
create or replace function public.log_follow_up(p_job_id uuid, p_next date default null)
returns void language sql security invoker set search_path = '' as $$
  update public.applications
     set followed_up_at = now(), follow_up_count = follow_up_count + 1, follow_up_on = p_next
   where job_id = p_job_id;
$$;
grant execute on function public.log_follow_up to authenticated;

-- Card view: expose follow-up state and notes (CSV export). New columns go at the end.
create or replace view public.job_cards with (security_invoker = true) as
select j.id, j.user_id, j.title, j.company, j.location, j.work_mode, j.url, j.posted_at, j.deadline,
       j.employment_type, j.first_seen, j.last_seen, j.status, j.status_reason, j.skip_kind, j.guard_flag,
       s.overall, s.verdict, s.technical, s.experience, s.behavioral, s.career,
       s.strengths, s.gaps, s.keyword_coverage, s.created_at as scored_at,
       coalesce((select array_agg(distinct js.source) from public.job_sources js where js.job_id = j.id), '{}') as sources,
       a.applied_at, a.channel, a.follow_up_on,
       a.followed_up_at, a.follow_up_count, a.notes as application_notes
from public.jobs j
left join lateral (
  select * from public.scores sc where sc.job_id = j.id and sc.kind = 'triage' order by sc.created_at desc limit 1
) s on true
left join public.applications a on a.job_id = j.id;
