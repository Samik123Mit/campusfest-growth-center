-- Raw tables mirror the sheets of "Attendee Dataset.xlsx" column-for-column.
-- Tables whose source has import-retry duplicates (daily_marketing, registration_history, checkins)
-- keep them: no PK on the stable ID, a surrogate _row instead. Dedupe happens in views (002).
-- Naive Excel datetimes are loaded as Asia/Kolkata wall-clock time.

create schema if not exists orig;

create table if not exists event (
  event_name text primary key,
  history_start date, history_end date,
  event_starts_at timestamptz, event_ends_at timestamptz,
  timezone text, currency text, fictional boolean
);

create table if not exists targets (
  target_version text primary key,
  effective_at timestamptz not null,
  identified_external_people_goal int, registration_goal int,
  unique_external_visitors_goal int, marketing_budget_inr int
);

create table if not exists campaigns (
  campaign_id text primary key,
  campaign_name text, channel text, target_audience text, objective text,
  owner_name text, owner_id text, created_at timestamptz,
  planned_start_at timestamptz, planned_end_at timestamptz
);

create table if not exists daily_marketing (
  _row bigserial primary key,
  activity_id text not null,
  campaign_id text, campaign_name text, owner_name text, owner_id text,
  activity_date date not null,
  impressions int, clicks int, reported_reach int, landing_page_sessions int,
  registration_starts int, marketing_spend_inr int, platform text
);
create index if not exists daily_marketing_activity_id on daily_marketing (activity_id);

create table if not exists people (
  person_id text primary key,
  person_name text, person_type text, first_seen_at timestamptz,
  first_touch_source text, first_campaign_id text, first_campaign_name text,
  owner_name text, owner_id text
);

create table if not exists interactions (
  interaction_id text primary key,
  person_id text, person_name text, campaign_id text, campaign_name text,
  owner_name text, owner_id text, occurred_at timestamptz, event_type text, detail text
);
create index if not exists interactions_person on interactions (person_id);

create table if not exists registrations (
  registration_id text primary key,
  person_id text, person_name text, campaign_id text, campaign_name text,
  owner_name text, owner_id text, registered_at timestamptz
);

create table if not exists registration_history (
  _row bigserial primary key,
  history_id text not null,
  registration_id text, person_id text, person_name text,
  campaign_id text, campaign_name text, owner_name text, owner_id text,
  effective_at timestamptz not null,
  status text check (status in ('interested','confirmed','cancelled','waitlisted'))
);
create index if not exists reg_history_reg on registration_history (registration_id, effective_at);

create table if not exists checkins (
  _row bigserial primary key,
  event_id text not null,
  person_id text, person_name text, registration_id text,
  campaign_id text, campaign_name text, owner_name text, owner_id text,
  occurred_at timestamptz not null,
  result text check (result in ('admitted','denied','pending')),
  verification text check (verification in ('verified','unverified')),
  source text
);
create index if not exists checkins_event_id on checkins (event_id);

-- App tables ---------------------------------------------------------------

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text,
  owner text,
  due_date date,
  campaign_id text,
  status text not null default 'todo' check (status in ('todo','in_progress','done')),
  source text not null default 'team' check (source in ('team','alert','copilot','planner')),
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2026 plan per channel and per new bet. kind='channel' rows map 1:1 to campaigns C01..C07.
create table if not exists campaign_plans (
  campaign_id text primary key,
  name text not null,
  kind text not null check (kind in ('channel','bet')),
  owner_name text,
  budget_2026_inr int not null default 0 check (budget_2026_inr >= 0),
  planned_start date, planned_end date,
  status text not null default 'planned' check (status in ('planned','active','paused','stopped','done')),
  metric_label text,
  metric_value numeric,      -- bets have no 2025 data; entered by hand
  notes text,
  check (planned_end is null or planned_start is null or planned_end >= planned_start)
);

-- Decision rules as data. params is a small JSON object whose keys depend on the rule id.
create table if not exists rules (
  id text primary key,
  scope text not null check (scope in ('channel','bet','pace')),
  name text not null,
  applies_to text,
  metric text,
  params jsonb not null,
  description text,
  sort int not null default 0
);

create table if not exists scenarios (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  budgets jsonb not null,          -- { campaign_id: inr }
  elasticity numeric not null,
  lift numeric not null,
  walk_ins int not null,
  extras jsonb not null default '{}'::jsonb,   -- { label: attendees }
  preset boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists chat_messages (
  id bigserial primary key,
  conversation_id text not null,
  role text not null check (role in ('user','model','tool')),
  content jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_conv on chat_messages (conversation_id, id);

-- Original-data snapshot and reset -----------------------------------------

-- Tables restored by "Reset to original data". Tasks, plans, scenarios and chat are user work and are kept.
create or replace function resettable_tables() returns text[] language sql immutable as $$
  select array['event','targets','campaigns','daily_marketing','people','interactions',
               'registrations','registration_history','checkins','rules']
$$;

create or replace function snapshot_orig() returns void language plpgsql as $$
declare t text;
begin
  foreach t in array resettable_tables() loop
    execute format('drop table if exists orig.%I', t);
    execute format('create table orig.%I as select * from public.%I', t, t);
  end loop;
end $$;

create or replace function reset_data() returns void language plpgsql as $$
declare t text;
begin
  foreach t in array resettable_tables() loop
    execute format('truncate public.%I', t);
    execute format('insert into public.%I select * from orig.%I', t, t);
  end loop;
end $$;
