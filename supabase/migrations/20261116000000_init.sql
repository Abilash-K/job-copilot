-- Job Hunt Copilot: initial schema (spec section 5).
-- Deviation from the spec text (flagged to owner): job_sources, scores, documents and applications
-- also carry user_id so that every table can use the RLS policy `user_id = auth.uid()` directly.

create extension if not exists pgcrypto;
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- profiles ----------
create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  full_name text,
  location text,
  target_roles text[],
  min_salary_lpa numeric,
  deal_breakers jsonb default '{"max_years_required":4,"relocation":false,"languages":["English","Tamil"]}'::jsonb,
  filters jsonb default '{}'::jsonb,   -- section 14 decision 5: blocklists, keywords, sources, schedule, budgets, models
  profile_md text,                      -- facts bank
  master_resume_tex text,               -- one-page LaTeX resume
  weights jsonb default '{"technical":30,"experience":25,"behavioral":15,"career":30}'::jsonb,
  updated_at timestamptz default now()
);

-- ---------- jobs ----------
create type public.job_status as enum (
  'new','skipped','ranked','shortlisted','tailored','applied',
  'interview','offer','rejected','withdrawn','expired','unreachable','dismissed');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  job_key text not null,
  fuzzy_key text not null,
  title text, company text, location text, work_mode text,
  url text, description text, description_hash text,
  posted_at date, deadline date, employment_type text, salary jsonb,
  first_seen timestamptz default now(),
  last_seen timestamptz default now(),
  status public.job_status default 'new',
  status_reason text,                   -- why skipped/excluded (Filtered out tab)
  guard_flag text,
  unique (user_id, job_key)
);
create index jobs_user_status_idx on public.jobs (user_id, status);
create index jobs_user_fuzzy_idx on public.jobs (user_id, fuzzy_key);

create table public.job_sources (
  job_id uuid references public.jobs on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text, source_job_id text, url text,
  seen_at timestamptz default now(),
  primary key (job_id, source, url)
);
create index job_sources_user_url_idx on public.job_sources (user_id, url);

create table public.scores (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.jobs on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text check (kind in ('triage','post_tailor')),
  technical int, experience int, behavioral int, career int,
  location_verdict text, language_gate text, eligibility_gate text,
  overall int, verdict text, strengths text[], gaps text[], reasons text,
  keyword_coverage numeric,
  model text, rubric_version text,
  created_at timestamptz default now()
);
create index scores_job_idx on public.scores (job_id, kind, created_at desc);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.jobs on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text check (kind in ('cv','cover_letter')),
  tex text, body_text text, pdf_path text,
  edits jsonb, grounding_report jsonb, layout_report jsonb, ats_report jsonb,
  version int default 1,
  created_at timestamptz default now()
);

create table public.applications (
  job_id uuid primary key references public.jobs on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  applied_at timestamptz, channel text,
  cv_document_id uuid references public.documents on delete set null,
  cover_document_id uuid references public.documents on delete set null,
  follow_up_on date, notes text
);

create table public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  company text,
  ats text check (ats in ('greenhouse','lever','ashby','smartrecruiters','workable')),
  board_slug text, careers_url text,
  enabled boolean default true,
  last_polled timestamptz, last_etag text, last_error text
);

create table public.source_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text,
  run_id uuid,
  provider_run_id text, items int, cost_usd numeric(10,4),
  month text,                           -- 'YYYY-MM'
  created_at timestamptz default now()
);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text check (kind in ('fetch','rank','tailor')),
  trigger text check (trigger in ('cron','manual','local')),
  status text,
  started_at timestamptz, finished_at timestamptz,
  stats jsonb,
  log text
);
alter table public.source_usage add constraint source_usage_run_fk
  foreign key (run_id) references public.runs on delete set null;

-- ---------- Row Level Security: every table, owner-only ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','jobs','job_sources','scores','documents',
                           'applications','watchlist','source_usage','runs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy owner_all on public.%I for all to authenticated
                     using (user_id = (select auth.uid()))
                     with check (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;

-- ---------- Auto-create a profile row on sign-up ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, location, target_roles)
  values (new.id, 'Chennai, Tamil Nadu, India',
          array['Business Analyst','Associate Business Analyst','Product Analyst','Business Systems Analyst']);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Realtime: the UI watches run progress ----------
alter publication supabase_realtime add table public.runs;

-- ---------- Storage: private bucket, path docs/{user_id}/{job_id}/... ----------
insert into storage.buckets (id, name, public) values ('docs', 'docs', false)
  on conflict (id) do nothing;

create policy docs_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy docs_owner_write on storage.objects for insert to authenticated
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy docs_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy docs_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
