-- Metrics layer. Every function takes p_as_of (a date) and means "end of that day in Asia/Kolkata":
-- nothing that happened after cutoff(p_as_of) may be counted. Counts are cast to int and ratios to
-- float8 so every Postgres driver returns plain JS numbers. Ratios are null when the denominator is 0.

create or replace function cutoff(p_as_of date) returns timestamptz language sql stable as $$
  select ((p_as_of + 1)::timestamp at time zone 'Asia/Kolkata')
$$;

create or replace function ist_date(p_ts timestamptz) returns date language sql stable as $$
  select (p_ts at time zone 'Asia/Kolkata')::date
$$;

-- Dedupe import-retry duplicates by stable ID (first loaded copy wins).
create or replace view v_daily_marketing as
  select distinct on (activity_id) * from daily_marketing order by activity_id, _row;
create or replace view v_reg_history as
  select distinct on (history_id) * from registration_history order by history_id, _row;
create or replace view v_checkins as
  select distinct on (event_id) * from checkins order by event_id, _row;

-- Real external attendance: one row per person per event day.
-- campaign_id is the registration's campaign; null = walk-in (no registration on the check-in).
create or replace function m_attendance(p_as_of date)
returns table (person_id text, campaign_id text, day date) language sql stable as $$
  select distinct c.person_id,
         case when c.registration_id is not null then coalesce(r.campaign_id, c.campaign_id) end,
         ist_date(c.occurred_at)
  from v_checkins c
  join people p on p.person_id = c.person_id
  left join registrations r on r.registration_id = c.registration_id
  where c.result = 'admitted' and c.verification = 'verified' and p.person_type = 'external'
    and c.occurred_at < cutoff(p_as_of)
$$;

-- Unique attendees. A person with any registered check-in is credited to that campaign; otherwise walk-in.
create or replace function m_attendees(p_as_of date)
returns table (person_id text, campaign_id text) language sql stable as $$
  select person_id, min(campaign_id) from m_attendance(p_as_of) group by person_id
$$;

-- Registrations made by the snapshot, with their latest status as of the snapshot (latest effective_at wins).
create or replace function m_latest_status(p_as_of date)
returns table (registration_id text, person_id text, campaign_id text, registered_at timestamptz, status text)
language sql stable as $$
  with h as (
    select distinct on (registration_id) registration_id, status
    from v_reg_history where effective_at < cutoff(p_as_of)
    order by registration_id, effective_at desc, history_id desc
  )
  select r.registration_id, r.person_id, r.campaign_id, r.registered_at, h.status
  from registrations r left join h on h.registration_id = r.registration_id
  where r.registered_at < cutoff(p_as_of)
$$;

create or replace function m_status_counts(p_as_of date)
returns table (status text, n int) language sql stable as $$
  select coalesce(status, 'no status yet'), count(*)::int from m_latest_status(p_as_of) group by 1 order by 2 desc
$$;

create or replace function m_channel_stats(p_as_of date)
returns table (
  campaign_id text, campaign_name text, channel text, owner_name text,
  spend int, impressions int, clicks int, sessions int, registration_starts int,
  known_people int, registrations int, confirmed int, attended int,
  show_up float8, cost_per_attendee float8, cost_per_confirmed float8
) language sql stable as $$
  with mk as (
    select campaign_id, sum(marketing_spend_inr) spend, sum(impressions) imp, sum(clicks) clk,
           sum(landing_page_sessions) ses, sum(registration_starts) rs
    from v_daily_marketing where activity_date <= p_as_of group by campaign_id
  ), kn as (
    select first_campaign_id campaign_id, count(*) n from people
    where person_type = 'external' and first_seen_at < cutoff(p_as_of) group by 1
  ), rg as (
    select campaign_id, count(*) reg, count(*) filter (where status = 'confirmed') conf
    from m_latest_status(p_as_of) group by campaign_id
  ), att as (
    select campaign_id, count(*) n from m_attendees(p_as_of) where campaign_id is not null group by campaign_id
  )
  select c.campaign_id, c.campaign_name, c.channel, c.owner_name,
         coalesce(mk.spend, 0)::int, coalesce(mk.imp, 0)::int, coalesce(mk.clk, 0)::int,
         coalesce(mk.ses, 0)::int, coalesce(mk.rs, 0)::int, coalesce(kn.n, 0)::int,
         coalesce(rg.reg, 0)::int, coalesce(rg.conf, 0)::int, coalesce(att.n, 0)::int,
         (att.n::float8 / nullif(rg.conf, 0)),
         (coalesce(mk.spend, 0)::float8 / nullif(att.n, 0)),
         (coalesce(mk.spend, 0)::float8 / nullif(rg.conf, 0))
  from campaigns c
  left join mk on mk.campaign_id = c.campaign_id
  left join kn on kn.campaign_id = c.campaign_id
  left join rg on rg.campaign_id = c.campaign_id
  left join att on att.campaign_id = c.campaign_id
  order by c.campaign_id
$$;

-- Target version in force at the snapshot (latest effective_at before cutoff). No row before the first plan.
create or replace function m_targets(p_as_of date)
returns table (target_version text, effective_at timestamptz, unique_external_visitors_goal int,
               registration_goal int, identified_external_people_goal int, marketing_budget_inr int)
language sql stable as $$
  select target_version, effective_at, unique_external_visitors_goal, registration_goal,
         identified_external_people_goal, marketing_budget_inr
  from targets where effective_at < cutoff(p_as_of) order by effective_at desc limit 1
$$;

-- Headline numbers. cost_per_attendee here = total spend / all unique attendees (walk-ins included),
-- matching how the planning model prices a whole plan. Per-channel cost uses attributed attendees only.
create or replace function m_overview(p_as_of date)
returns table (
  as_of date, attendees int, attributed int, walk_ins int, known_people int,
  registrations int, confirmed int, show_up float8, spend int, cost_per_attendee float8,
  cost_per_confirmed float8, target_version text, visitors_goal int, registration_goal int,
  identified_people_goal int, budget int
) language sql stable as $$
  with a as (select count(*) n, count(campaign_id) attr from m_attendees(p_as_of)),
       r as (select count(*) reg, count(*) filter (where status = 'confirmed') conf from m_latest_status(p_as_of)),
       s as (select coalesce(sum(marketing_spend_inr), 0) spend from v_daily_marketing where activity_date <= p_as_of),
       k as (select count(*) n from people where person_type = 'external' and first_seen_at < cutoff(p_as_of)),
       t as (select * from m_targets(p_as_of))
  select p_as_of, a.n::int, a.attr::int, (a.n - a.attr)::int, k.n::int, r.reg::int, r.conf::int,
         a.attr::float8 / nullif(r.conf, 0), s.spend::int,
         s.spend::float8 / nullif(a.n, 0), s.spend::float8 / nullif(r.conf, 0),
         t.target_version, t.unique_external_visitors_goal, t.registration_goal,
         t.identified_external_people_goal, t.marketing_budget_inr
  from a, r, s, k left join t on true
$$;

-- "Where we lose people". saw and visited are anonymous platform counts, not people.
-- came = attendees credited to a campaign (walk-ins never registered, so they are not part of this journey).
create or replace function m_funnel(p_as_of date, p_campaign text default null)
returns table (step_order int, step text, value int, unit text, conversion float8)
language sql stable as $$
  with s as (
    select 1 o, 'saw' st, coalesce(sum(impressions), 0) v, 'impressions' u
      from v_daily_marketing where activity_date <= p_as_of and (p_campaign is null or campaign_id = p_campaign)
    union all
    select 2, 'visited', coalesce(sum(landing_page_sessions), 0), 'landing-page sessions'
      from v_daily_marketing where activity_date <= p_as_of and (p_campaign is null or campaign_id = p_campaign)
    union all
    select 3, 'known person', count(*), 'people'
      from people where person_type = 'external' and first_seen_at < cutoff(p_as_of)
        and (p_campaign is null or first_campaign_id = p_campaign)
    union all
    select 4, 'registered', count(*), 'registrations'
      from m_latest_status(p_as_of) where p_campaign is null or campaign_id = p_campaign
    union all
    select 5, 'confirmed', count(*) filter (where status = 'confirmed'), 'registrations'
      from m_latest_status(p_as_of) where p_campaign is null or campaign_id = p_campaign
    union all
    select 6, 'came', count(*), 'people'
      from m_attendees(p_as_of) where campaign_id is not null and (p_campaign is null or campaign_id = p_campaign)
  )
  select o, st, v::int, u, v::float8 / nullif(lag(v) over (order by o), 0) from s order by o
$$;

-- Unique attendees per event day, and the day 1 / day 2 overlap.
create or replace function m_day_overlap(p_as_of date)
returns table (day1 date, day2 date, day1_people int, day2_people int, both_days int,
               day1_only int, day2_only int, either_day int)
language sql stable as $$
  with e as (select ist_date(event_starts_at) d1, ist_date(event_ends_at) d2 from event limit 1),
       p as (select person_id, bool_or(day = e.d1) on1, bool_or(day = e.d2) on2
             from m_attendance(p_as_of), e group by person_id)
  select e.d1, e.d2,
         count(*) filter (where on1)::int, count(*) filter (where on2)::int,
         count(*) filter (where on1 and on2)::int, count(*) filter (where on1 and not on2)::int,
         count(*) filter (where on2 and not on1)::int, count(p.person_id)::int
  from e left join p on true group by e.d1, e.d2
$$;

-- Attendance rate of registered people with vs without an engagement event. Correlation only.
create or replace function m_engagement_lift(p_as_of date, p_event_type text)
returns table (cohort text, people int, attended int, rate float8) language sql stable as $$
  with reg as (select distinct person_id from m_latest_status(p_as_of)),
       eng as (select distinct person_id from interactions
               where event_type = p_event_type and occurred_at < cutoff(p_as_of)),
       att as (select person_id from m_attendees(p_as_of))
  select case when e.person_id is null then 'without' else 'with' end,
         count(*)::int, count(a.person_id)::int, count(a.person_id)::float8 / nullif(count(*), 0)
  from reg r left join eng e on e.person_id = r.person_id left join att a on a.person_id = r.person_id
  group by 1 order by 1 desc
$$;

-- Time series from the start of history to the snapshot. Weeks are counted from history_start (week 1 = 15-21 Jan).
-- Additive metrics are summed per period (attendees = distinct people per period); 'confirmed' is a stock:
-- confirmed registrations as of each period end. The metric name is validated in lib/metrics.ts.
create or replace function m_trend(p_as_of date, p_metric text, p_grain text default 'week', p_campaign text default null)
returns table (period int, period_start date, period_end date, value float8, cumulative float8)
language sql stable as $$
  with h as (select history_start s, case when p_grain = 'day' then 1 else 7 end step from event limit 1),
  p as (
    select row_number() over (order by d)::int n, d::date ps, least(d::date + h.step - 1, p_as_of) pe
    from h, generate_series(h.s, p_as_of, make_interval(days => h.step)) d
  ),
  facts as (
    select activity_date d, null::text pid, (case p_metric
        when 'spend' then marketing_spend_inr when 'impressions' then impressions when 'clicks' then clicks
        when 'sessions' then landing_page_sessions when 'registration_starts' then registration_starts end)::float8 v
      from v_daily_marketing
      where p_metric in ('spend','impressions','clicks','sessions','registration_starts')
        and activity_date <= p_as_of and (p_campaign is null or campaign_id = p_campaign)
    union all
    select ist_date(registered_at), null, 1 from registrations
      where p_metric = 'registrations' and registered_at < cutoff(p_as_of) and (p_campaign is null or campaign_id = p_campaign)
    union all
    select a.day, a.person_id, 1 from m_attendance(p_as_of) a
      where p_metric = 'attendees' and (p_campaign is null or a.campaign_id = p_campaign)
  ),
  agg as (
    select ((f.d - h.s) / h.step + 1)::int n,
           case when p_metric = 'attendees' then count(distinct f.pid)::float8 else sum(f.v) end v
    from facts f, h where f.d >= h.s group by 1
  ),
  stock as (
    select p.n, (select count(*) from m_latest_status(p.pe) l
                 where l.status = 'confirmed' and (p_campaign is null or l.campaign_id = p_campaign))::float8 v
    from p where p_metric = 'confirmed'
  )
  select p.n, p.ps, p.pe, coalesce(s.v, a.v, 0),
         case when p_metric = 'confirmed' then coalesce(s.v, 0)
              else sum(coalesce(a.v, 0)) over (order by p.n) end
  from p left join agg a on a.n = p.n left join stock s on s.n = p.n
  order by p.n
$$;
