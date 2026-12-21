-- Data migration: the rules in force from 2027-03-01 and the earlier values of the new kinds.
-- A break of zero minutes and a daily threshold longer than any day keep stage 1 unchanged.
INSERT INTO "rules" ("id", "kind", "country", "valid_from", "value")
SELECT md5('rule:' || "kind" || ':' || coalesce("country", '') || ':' || "valid_from")::uuid,
  "kind"::"rule_kind", "country"::"country", "valid_from"::date, "value"
FROM (VALUES
  ('break_after_minutes', NULL, '2020-01-01', 360),
  ('break_minutes', NULL, '2020-01-01', 0),
  ('overtime_day_minutes', NULL, '2020-01-01', 1500),
  ('break_minutes', NULL, '2027-03-01', 30),
  ('overtime_day_minutes', 'PL', '2027-03-01', 480),
  ('min_rest_minutes', 'PL', '2027-03-01', 720)
) AS "stage_two" ("kind", "country", "valid_from", "value");
