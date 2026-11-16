-- Phase 2: automatic fetching. Source health/locks, LLM request budget, Apify spend, schedules.

-- ---------- per-source state: health, lock, counters ----------
create table public.source_state (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  source text not null,
  status text not null default 'ok',          -- ok | degraded | blocked_in_cloud | budget_paused | disabled
  last_run_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  consecutive_errors int not null default 0,
  consecutive_empty int not null default 0,   -- runs in a row with 0 results (health rule, decision 4)
  runs_today int not null default 0,
  runs_today_date date,
  last_window_end timestamptz,                -- recency window: fetch only jobs since the last successful run
  locked_until timestamptz,                   -- short lease so overlapping schedules never double-fetch
  primary key (user_id, source)
);

-- Atomically claim a source for `ttl_seconds`. Returns true if this caller got the lease.
create or replace function public.claim_source(p_user uuid, p_source text, ttl_seconds int default 900)
returns boolean language plpgsql security definer set search_path = '' as $$
declare got boolean;
begin
  if auth.role() <> 'service_role' and p_user is distinct from auth.uid() then
    raise exception 'not allowed';
  end if;
  insert into public.source_state (user_id, source) values (p_user, p_source) on conflict do nothing;
  update public.source_state
     set locked_until = now() + make_interval(secs => ttl_seconds)
   where user_id = p_user and source = p_source and (locked_until is null or locked_until < now())
  returning true into got;
  return coalesce(got, false);
end $$;

create or replace function public.release_source(p_user uuid, p_source text)
returns void language sql security definer set search_path = '' as $$
  update public.source_state set locked_until = null
   where user_id = p_user and source = p_source
     and (auth.role() = 'service_role' or p_user = auth.uid());
$$;

-- ---------- LLM request budget (free models are rate-limited per day) ----------
create table public.llm_usage (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  requests int not null default 0,
  primary key (user_id, day)
);

-- Reserve n requests if the daily budget allows; returns how many were granted (0..n).
create or replace function public.reserve_llm_requests(p_user uuid, p_n int, p_budget int)
returns int language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date; used int; grant_n int;
begin
  if auth.role() <> 'service_role' and p_user is distinct from auth.uid() then
    raise exception 'not allowed';
  end if;
  insert into public.llm_usage (user_id, day) values (p_user, d) on conflict do nothing;
  select requests into used from public.llm_usage where user_id = p_user and day = d for update;
  grant_n := greatest(0, least(p_n, p_budget - used));
  update public.llm_usage set requests = requests + grant_n where user_id = p_user and day = d;
  return grant_n;
end $$;

-- ---------- Apify spend (section 4.2) ----------
create index source_usage_user_month_idx on public.source_usage (user_id, month);
create or replace view public.apify_spend with (security_invoker = true) as
select user_id, month, source, sum(cost_usd)::numeric(10,4) as cost_usd, sum(items) as items, count(*) as runs
from public.source_usage group by user_id, month, source;

-- ---------- runs: progress + which sources ----------
alter table public.runs add column sources text[], add column progress jsonb default '{}'::jsonb;

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['source_state','llm_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy owner_all on public.%I for all to authenticated
                     using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t);
  end loop;
end $$;
alter publication supabase_realtime add table public.source_state;

-- ---------- Schedules (section 10): pg_cron → pg_net → Edge Function dispatch-run ----------
-- The project URL and a shared cron secret live in Vault (set once, outside git):
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<random>', 'cron_secret');   -- same value as the CRON_SECRET function secret
create or replace function public.dispatch_scheduled(p_kind text, p_sources text[])
returns void language plpgsql security definer set search_path = '' as $$
declare url text; secret text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if url is null or secret is null then
    raise warning 'dispatch_scheduled: vault secrets project_url / cron_secret are not set';
    return;
  end if;
  perform net.http_post(
    url := url || '/functions/v1/dispatch-run',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Cron-Secret', secret),
    body := jsonb_build_object('kind', p_kind, 'sources', to_jsonb(p_sources), 'trigger', 'cron'),
    timeout_milliseconds := 30000
  );
end $$;
revoke all on function public.dispatch_scheduled(text, text[]) from public, anon, authenticated;

-- Times are UTC (IST = UTC+5:30). All editable later from Settings (Phase 2 UI) via cron.alter_job.
select cron.schedule('watchlist-30min',  '*/30 1-16 * * *',       $$select public.dispatch_scheduled('fetch', array['watchlist'])$$);
select cron.schedule('free-sources-3h',  '30 2,5,8,11,14 * * 1-5', $$select public.dispatch_scheduled('fetch', array['linkedin','adzuna','freehire'])$$);
select cron.schedule('apify-daily',      '0 3 * * 1-5',            $$select public.dispatch_scheduled('fetch', array['apify-naukri','apify-indeed','apify-wellfound'])$$);
select cron.schedule('expiry-sweep',     '15 0 * * *',             $$update public.jobs set status = 'expired', status_reason = 'Deadline passed'
                                                                      where deadline < (now() at time zone 'Asia/Kolkata')::date
                                                                        and status in ('new','ranked','shortlisted','skipped')$$);
