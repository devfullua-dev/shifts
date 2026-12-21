-- Hand-written body of a generated migration: all pending migrations share one transaction, and
-- PostgreSQL forbids using a value added by ADD VALUE in it. A recreated type has no such limit.
ALTER TYPE "public"."rule_kind" RENAME TO "rule_kind_stage_one";--> statement-breakpoint
CREATE TYPE "public"."rule_kind" AS ENUM('min_shift_minutes', 'max_shift_minutes', 'min_rest_minutes', 'max_consecutive_days', 'max_week_minutes', 'overtime_week_minutes', 'adult_age', 'minor_night_start', 'minor_night_end', 'minor_max_day_minutes', 'night_start', 'night_end', 'night_premium_percent', 'holiday_percent', 'overtime_percent', 'early_punch_minutes', 'late_grace_minutes', 'no_show_minutes', 'auto_out_minutes', 'swap_expiry_minutes', 'break_after_minutes', 'break_minutes', 'overtime_day_minutes');--> statement-breakpoint
ALTER TABLE "rules" ALTER COLUMN "kind" TYPE "public"."rule_kind" USING "kind"::text::"public"."rule_kind";--> statement-breakpoint
DROP TYPE "public"."rule_kind_stage_one";
