CREATE TYPE "public"."country" AS ENUM('UA', 'PL');--> statement-breakpoint
CREATE TYPE "public"."currency" AS ENUM('UAH', 'PLN');--> statement-breakpoint
CREATE TYPE "public"."locale" AS ENUM('uk', 'pl');--> statement-breakpoint
CREATE TYPE "public"."pay_category" AS ENUM('base', 'night', 'holiday', 'overtime', 'correction');--> statement-breakpoint
CREATE TYPE "public"."position" AS ENUM('barista', 'senior_barista', 'cashier');--> statement-breakpoint
CREATE TYPE "public"."punch_kind" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TYPE "public"."punch_source" AS ENUM('kiosk', 'auto', 'manager');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('employee', 'manager', 'accountant');--> statement-breakpoint
CREATE TYPE "public"."rule_kind" AS ENUM('min_shift_minutes', 'max_shift_minutes', 'min_rest_minutes', 'max_consecutive_days', 'max_week_minutes', 'overtime_week_minutes', 'adult_age', 'minor_night_start', 'minor_night_end', 'minor_max_day_minutes', 'night_start', 'night_end', 'night_premium_percent', 'holiday_percent', 'overtime_percent', 'early_punch_minutes', 'late_grace_minutes', 'no_show_minutes', 'auto_out_minutes', 'swap_expiry_minutes');--> statement-breakpoint
CREATE TYPE "public"."swap_status" AS ENUM('offered', 'accepted', 'approved', 'rejected', 'declined', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."time_off_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."time_zone" AS ENUM('Europe/Kyiv', 'Europe/Warsaw');--> statement-breakpoint
CREATE TYPE "public"."week_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "employee_points" (
	"employee_id" uuid NOT NULL,
	"point_id" uuid NOT NULL,
	CONSTRAINT "employee_points_employee_id_point_id_pk" PRIMARY KEY("employee_id","point_id")
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY NOT NULL,
	"birth_date" date NOT NULL,
	"contract_week_minutes" integer NOT NULL,
	"pin_hash" text NOT NULL,
	CONSTRAINT "employees_pinHash_unique" UNIQUE("pin_hash")
);
--> statement-breakpoint
CREATE TABLE "points" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"country" "country" NOT NULL,
	"time_zone" time_zone NOT NULL,
	"currency" "currency" NOT NULL,
	CONSTRAINT "points_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "rates" (
	"employee_id" uuid NOT NULL,
	"position" "position" NOT NULL,
	"valid_from" date NOT NULL,
	"per_hour" integer NOT NULL,
	CONSTRAINT "rates_employee_id_position_valid_from_pk" PRIMARY KEY("employee_id","position","valid_from"),
	CONSTRAINT "rates_positive" CHECK ("rates"."per_hour" > 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unavailability" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"from_minute" integer NOT NULL,
	"to_minute" integer NOT NULL,
	CONSTRAINT "unavailability_weekday" CHECK ("unavailability"."weekday" between 1 and 7),
	CONSTRAINT "unavailability_from" CHECK ("unavailability"."from_minute" between 0 and 1439),
	CONSTRAINT "unavailability_to" CHECK ("unavailability"."to_minute" between 0 and 1439)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"role" "user_role" NOT NULL,
	"locale" "locale" NOT NULL,
	"managed_point_id" uuid,
	CONSTRAINT "users_name_unique" UNIQUE("name"),
	CONSTRAINT "users_manager_point" CHECK (("users"."role" = 'manager') = ("users"."managed_point_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"country" "country" NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "holidays_country_date_pk" PRIMARY KEY("country","date")
);
--> statement-breakpoint
CREATE TABLE "rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "rule_kind" NOT NULL,
	"country" "country",
	"valid_from" date NOT NULL,
	"value" integer NOT NULL,
	CONSTRAINT "rules_kind_country_from" UNIQUE NULLS NOT DISTINCT("kind","country","valid_from")
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"shift_id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"assigned_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demand_templates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"point_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"from_minute" integer NOT NULL,
	"to_minute" integer NOT NULL,
	"position" "position" NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "overtime_approvals" (
	"employee_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"approved_by" uuid NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "overtime_approvals_employee_id_week_start_pk" PRIMARY KEY("employee_id","week_start")
);
--> statement-breakpoint
CREATE TABLE "schedule_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"week_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"details" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"request_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"week_id" uuid NOT NULL,
	"point_id" uuid NOT NULL,
	"position" "position" NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"urgent" boolean NOT NULL,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "shifts_interval_key" UNIQUE("id","starts_at","ends_at"),
	CONSTRAINT "shifts_interval" CHECK ("shifts"."ends_at" > "shifts"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "swaps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"shift_id" uuid NOT NULL,
	"from_employee_id" uuid NOT NULL,
	"to_employee_id" uuid,
	"return_shift_id" uuid,
	"status" "swap_status" NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "time_off" (
	"id" uuid PRIMARY KEY NOT NULL,
	"employee_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"status" time_off_status NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	CONSTRAINT "time_off_dates" CHECK ("time_off"."to_date" >= "time_off"."from_date")
);
--> statement-breakpoint
CREATE TABLE "weeks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"point_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"status" "week_status" NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "weeks_point_start" UNIQUE("point_id","week_start"),
	CONSTRAINT "weeks_monday" CHECK (extract(isodow from "weeks"."week_start") = 1)
);
--> statement-breakpoint
ALTER TABLE "employee_points" ADD CONSTRAINT "employee_points_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_points" ADD CONSTRAINT "employee_points_point_id_points_id_fk" FOREIGN KEY ("point_id") REFERENCES "public"."points"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unavailability" ADD CONSTRAINT "unavailability_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_managed_point_id_points_id_fk" FOREIGN KEY ("managed_point_id") REFERENCES "public"."points"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_shift" FOREIGN KEY ("shift_id","starts_at","ends_at") REFERENCES "public"."shifts"("id","starts_at","ends_at") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "demand_templates" ADD CONSTRAINT "demand_templates_point_id_points_id_fk" FOREIGN KEY ("point_id") REFERENCES "public"."points"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overtime_approvals" ADD CONSTRAINT "overtime_approvals_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overtime_approvals" ADD CONSTRAINT "overtime_approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_point_id_points_id_fk" FOREIGN KEY ("point_id") REFERENCES "public"."points"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swaps" ADD CONSTRAINT "swaps_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swaps" ADD CONSTRAINT "swaps_from_employee_id_employees_id_fk" FOREIGN KEY ("from_employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swaps" ADD CONSTRAINT "swaps_to_employee_id_employees_id_fk" FOREIGN KEY ("to_employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swaps" ADD CONSTRAINT "swaps_return_shift_id_shifts_id_fk" FOREIGN KEY ("return_shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swaps" ADD CONSTRAINT "swaps_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weeks" ADD CONSTRAINT "weeks_point_id_points_id_fk" FOREIGN KEY ("point_id") REFERENCES "public"."points"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignments_employee" ON "assignments" USING btree ("employee_id","starts_at");--> statement-breakpoint
CREATE INDEX "shifts_point_start" ON "shifts" USING btree ("point_id","starts_at");--> statement-breakpoint
CREATE INDEX "shifts_week" ON "shifts" USING btree ("week_id");--> statement-breakpoint
CREATE UNIQUE INDEX "swaps_one_open_per_shift" ON "swaps" USING btree ("shift_id") WHERE "swaps"."status" in ('offered', 'accepted');