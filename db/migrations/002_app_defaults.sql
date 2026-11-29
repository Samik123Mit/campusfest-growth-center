-- Default decision rules, 2026 plan and preset scenarios (from the strategy slides).
-- Inserted only when missing, so re-running migrations never overwrites user edits.

insert into rules (id, scope, name, applies_to, metric, params, description, sort) values
 ('channel_change', 'channel', 'Change', null, 'cost_per_attendee',
  '{"cost_per_attendee_gt": 250, "channels": ["creators"]}',
  'Creator-type channel costing more than ₹250 per attendee: rebuild it, do not just cut it.', 1),
 ('channel_stop', 'channel', 'Stop', null, 'cost_per_attendee, show_up',
  '{"cost_per_attendee_gt": 250, "show_up_lt": 0.62}',
  'More than ₹250 per attendee and under 62% show-up.', 2),
 ('channel_scale', 'channel', 'Scale up', null, 'cost_per_attendee, show_up',
  '{"cost_per_attendee_lt": 90, "show_up_gte": 0.85}',
  'Under ₹90 per attendee and at least 85% show-up.', 3),
 ('bet_showup', 'bet', 'Show-up engine', 'B01', '"I''m coming" reply rate',
  '{"higher_is_better": true, "scale": 0.60, "change_from": 0.40, "stop_below": null, "stop_note": "registrations fall 10%"}',
  'Scale ≥ 60%, change 40–60%, stop if registrations fall 10%.', 10),
 ('bet_chapters', 'bet', 'College Chapters', 'B02', 'colleges signed by week 3',
  '{"higher_is_better": true, "scale": 15, "change_from": 10, "stop_below": 10}',
  'Scale ≥ 15, change 10–14, stop < 10.', 11),
 ('bet_referral', 'bet', 'Referral loop', 'B03', 'friends registered per referrer (K)',
  '{"higher_is_better": true, "scale": 0.25, "change_from": 0.10, "stop_below": 0.10}',
  'Scale ≥ 0.25, change 0.10–0.25, stop < 0.10.', 12),
 ('bet_paid', 'bet', 'Paid rebuild', 'B04', 'cost per confirmed sign-up (₹)',
  '{"higher_is_better": false, "scale": 100, "change_to": 150, "stop_above": 150, "stop_note": "for 2 weeks"}',
  'Scale < ₹100, change ₹100–150, stop > ₹150 for 2 weeks.', 13),
 ('bet_shuttles', 'bet', 'Sponsor shuttles', 'B05', 'seats booked',
  '{"higher_is_better": true, "scale": 0.60, "change_from": 0.30, "stop_below": 0.30, "stop_note": "or no sponsor"}',
  'Scale ≥ 60%, change 30–60%, stop if no sponsor or < 30%.', 14),
 ('pace', 'pace', 'North-star pace', null, 'cumulative registrations vs registration goal',
  '{"alarm_ratio": 0.85, "checkpoint_weeks_before_event": 6}',
  'Alarm when cumulative registrations are below 85% of the 2025 curve scaled to the registration goal.', 20)
on conflict (id) do nothing;

insert into campaign_plans (campaign_id, name, kind, owner_name, budget_2026_inr, status, metric_label, notes) values
 ('C01', 'Campus Ambassadors',   'channel', 'Meera Iyer',   55000, 'planned', null, null),
 ('C02', 'Paid Social',          'channel', 'Arjun Verma',  40000, 'planned', null, 'Cut from ₹93k; part of the paid and creator rebuild.'),
 ('C03', 'Creator Partners',     'channel', 'Nisha Rao',    20000, 'planned', null, 'Cut from ₹59k; part of the paid and creator rebuild.'),
 ('C04', 'College Partnerships', 'channel', 'Meera Iyer',   75000, 'planned', null, 'Carries the College Chapters bet.'),
 ('C05', 'Student Referrals',    'channel', 'Dev Malhotra', 55000, 'planned', null, 'Carries the Referral loop bet.'),
 ('C06', 'Organic Search',       'channel', 'Arjun Verma',  20000, 'planned', null, null),
 ('C07', 'Community Groups',     'channel', 'Nisha Rao',    25000, 'planned', null, null),
 ('B01', 'Show-up engine (reminders)',                  'bet', null, 10000, 'planned', '"I''m coming" reply rate', 'New line item.'),
 ('B02', 'College Chapters + inter-college league',     'bet', null, 0, 'planned', 'colleges signed by week 3', 'Funded inside College Partnerships (C04).'),
 ('B03', 'Referral loop',                               'bet', null, 0, 'planned', 'friends registered per referrer (K)', 'Funded inside Student Referrals (C05).'),
 ('B04', 'Paid and creator rebuild',                    'bet', null, 0, 'planned', 'cost per confirmed sign-up (₹)', 'Enabler: frees ₹92k from Paid Social and Creators.'),
 ('B05', 'Sponsor shuttles',                            'bet', null, 0, 'planned', 'seats booked', 'Sponsor-funded: no marketing budget.')
on conflict (campaign_id) do nothing;

insert into scenarios (name, budgets, elasticity, lift, walk_ins, extras, preset) values
 ('Base',
  '{"C01":55000,"C02":40000,"C03":20000,"C04":75000,"C05":55000,"C06":20000,"C07":25000,"B01":10000}',
  0.6, 0.05, 150, '{}', true),
 ('Stretch',
  '{"C01":55000,"C02":40000,"C03":20000,"C04":75000,"C05":55000,"C06":20000,"C07":25000,"B01":10000}',
  0.75, 0.10, 250,
  '{"Inter-college league with Day 2 finals":500,"Day 2 hook":200,"Sponsor-funded shuttles":300}', true)
on conflict (name) do nothing;
