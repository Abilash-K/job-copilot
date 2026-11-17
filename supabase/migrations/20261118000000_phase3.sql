-- Phase 3: tailoring. Documents carry the edit diff, audit reports and before/after scores;
-- runs know which jobs a tailor run covers (the UI watches them through Realtime).

alter table public.documents
  add column tex_path text,
  add column run_id uuid references public.runs on delete set null,
  add column report jsonb;           -- {before, after, coverage, gaps, warnings, models, requests}
create unique index documents_job_kind_version_idx on public.documents (job_id, kind, version);
create index documents_job_idx on public.documents (job_id, version desc);

alter table public.runs add column job_ids uuid[];
create index runs_job_ids_idx on public.runs using gin (job_ids);
