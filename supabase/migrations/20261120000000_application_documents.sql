-- Attach the tailored résumé + cover letter to an application when it's marked applied, so the Tracker
-- can show exactly what was sent. Later re-tailoring doesn't change what's attached.

create or replace function public.mark_applied(
  p_job_id uuid, p_applied_at timestamptz default now(), p_channel text default null,
  p_notes text default null, p_follow_up_on date default null
) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_cv uuid; v_cover uuid;
begin
  select id into v_cv from public.documents
   where job_id = p_job_id and kind = 'cv' and pdf_path is not null
   order by version desc limit 1;
  select id into v_cover from public.documents
   where job_id = p_job_id and kind = 'cover_letter' and pdf_path is not null
   order by version desc limit 1;

  insert into public.applications (job_id, user_id, applied_at, channel, notes, follow_up_on,
                                   cv_document_id, cover_document_id)
  values (p_job_id, auth.uid(), p_applied_at, p_channel, p_notes,
          coalesce(p_follow_up_on, (p_applied_at + interval '7 days')::date), v_cv, v_cover)
  on conflict (job_id) do update
    set applied_at = excluded.applied_at, channel = excluded.channel,
        notes = excluded.notes, follow_up_on = excluded.follow_up_on,
        cv_document_id = coalesce(excluded.cv_document_id, public.applications.cv_document_id),
        cover_document_id = coalesce(excluded.cover_document_id, public.applications.cover_document_id);
  update public.jobs set status = 'applied'
   where id = p_job_id
     and status::text not in ('applied','screening','interview','offer','rejected','withdrawn');
  if not found and not exists (select 1 from public.jobs where id = p_job_id) then
    raise exception 'job not found';
  end if;
end $$;

-- Applications made before this migration: attach whatever was generated for them.
update public.applications a
   set cv_document_id = (select d.id from public.documents d
                          where d.job_id = a.job_id and d.kind = 'cv' and d.pdf_path is not null
                          order by d.version desc limit 1)
 where a.cv_document_id is null;
update public.applications a
   set cover_document_id = (select d.id from public.documents d
                             where d.job_id = a.job_id and d.kind = 'cover_letter' and d.pdf_path is not null
                             order by d.version desc limit 1)
 where a.cover_document_id is null;

-- Card view: the PDFs to show (attached to the application, else the latest generated).
create or replace view public.job_cards with (security_invoker = true) as
select j.id, j.user_id, j.title, j.company, j.location, j.work_mode, j.url, j.posted_at, j.deadline,
       j.employment_type, j.first_seen, j.last_seen, j.status, j.status_reason, j.skip_kind, j.guard_flag,
       s.overall, s.verdict, s.technical, s.experience, s.behavioral, s.career,
       s.strengths, s.gaps, s.keyword_coverage, s.created_at as scored_at,
       coalesce((select array_agg(distinct js.source) from public.job_sources js where js.job_id = j.id), '{}') as sources,
       a.applied_at, a.channel, a.follow_up_on,
       a.followed_up_at, a.follow_up_count, a.notes as application_notes,
       coalesce(
         (select d.pdf_path from public.documents d where d.id = a.cv_document_id),
         (select d.pdf_path from public.documents d
           where d.job_id = j.id and d.kind = 'cv' and d.pdf_path is not null
           order by d.version desc limit 1)
       ) as cv_pdf_path,
       coalesce(
         (select d.pdf_path from public.documents d where d.id = a.cover_document_id),
         (select d.pdf_path from public.documents d
           where d.job_id = j.id and d.kind = 'cover_letter' and d.pdf_path is not null
           order by d.version desc limit 1)
       ) as cover_pdf_path
from public.jobs j
left join lateral (
  select * from public.scores sc where sc.job_id = j.id and sc.kind = 'triage' order by sc.created_at desc limit 1
) s on true
left join public.applications a on a.job_id = j.id;
