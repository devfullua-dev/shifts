-- Custom SQL migration file, put your code below! --
-- Data migration: the stage 1 values of ADR 0003, the same for both countries. Ids follow from
-- the key, so every installation holds identical rows.
INSERT INTO "rules" ("id", "kind", "country", "valid_from", "value")
SELECT md5('rule:' || "kind" || '::2020-01-01')::uuid, "kind"::"rule_kind", NULL, DATE '2020-01-01', "value"
FROM (VALUES
  ('min_shift_minutes', 240),
  ('max_shift_minutes', 720),
  ('min_rest_minutes', 660),
  ('max_consecutive_days', 6),
  ('max_week_minutes', 2880),
  ('overtime_week_minutes', 2400),
  ('adult_age', 18),
  ('minor_night_start', 1320),
  ('minor_night_end', 360),
  ('minor_max_day_minutes', 480),
  ('night_start', 1320),
  ('night_end', 360),
  ('night_premium_percent', 20),
  ('holiday_percent', 200),
  ('overtime_percent', 150),
  ('early_punch_minutes', 15),
  ('late_grace_minutes', 5),
  ('no_show_minutes', 30),
  ('auto_out_minutes', 120),
  ('swap_expiry_minutes', 720)
) AS "stage_one" ("kind", "value");
