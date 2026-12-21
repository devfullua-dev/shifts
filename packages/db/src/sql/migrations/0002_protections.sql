-- Custom SQL migration file, put your code below! --
-- Guarantees the schema builder cannot express; ADR 0006 explains them.
-- btree_gist lets the exclusion constraint compare employee ids next to time ranges.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint

-- One employee never holds two overlapping shifts. Deferrable, so that one statement can swap
-- shifts that overlap each other.
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_no_overlap"
  EXCLUDE USING gist ("employee_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
  DEFERRABLE INITIALLY IMMEDIATE;--> statement-breakpoint

CREATE FUNCTION "reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% of % is forbidden', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_ARGV[0];
END $$;--> statement-breakpoint

-- The punch journal is append-only.
CREATE TRIGGER "punches_append_only" BEFORE UPDATE OR DELETE ON "punches"
  FOR EACH ROW EXECUTE FUNCTION "reject_change"('punches_append_only');--> statement-breakpoint
CREATE TRIGGER "punches_no_truncate" BEFORE TRUNCATE ON "punches"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"('punches_append_only');--> statement-breakpoint

-- A closed period and its frozen payslips never change.
CREATE TRIGGER "pay_periods_closed" BEFORE UPDATE OR DELETE ON "pay_periods"
  FOR EACH ROW WHEN (OLD."closed_at" IS NOT NULL)
  EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint
CREATE TRIGGER "payslips_frozen" BEFORE UPDATE OR DELETE ON "payslips"
  FOR EACH ROW EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint
CREATE TRIGGER "payslip_lines_frozen" BEFORE UPDATE OR DELETE ON "payslip_lines"
  FOR EACH ROW EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint
CREATE TRIGGER "pay_periods_no_truncate" BEFORE TRUNCATE ON "pay_periods"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint
CREATE TRIGGER "payslips_no_truncate" BEFORE TRUNCATE ON "payslips"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint
CREATE TRIGGER "payslip_lines_no_truncate" BEFORE TRUNCATE ON "payslip_lines"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint
CREATE TRIGGER "pay_corrections_no_truncate" BEFORE TRUNCATE ON "pay_corrections"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_change"('closed_period');--> statement-breakpoint

-- Nothing is added to a closed period either. The share lock makes a row written while the
-- period is being closed wait for that transaction and then see the result.
CREATE FUNCTION "require_open_period"("period" uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE "closed" timestamptz;
BEGIN
  SELECT "closed_at" INTO "closed" FROM "pay_periods" WHERE "id" = "period" FOR SHARE;
  IF "closed" IS NOT NULL THEN
    RAISE EXCEPTION 'the period is closed'
      USING ERRCODE = 'restrict_violation', CONSTRAINT = 'closed_period';
  END IF;
END $$;--> statement-breakpoint

CREATE FUNCTION "payslips_into_open_period"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "require_open_period"(NEW."period_id");
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "payslips_open_period" BEFORE INSERT ON "payslips"
  FOR EACH ROW EXECUTE FUNCTION "payslips_into_open_period"();--> statement-breakpoint

CREATE FUNCTION "payslip_lines_into_open_period"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "require_open_period"("period_id") FROM "payslips" WHERE "id" = NEW."payslip_id";
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "payslip_lines_open_period" BEFORE INSERT ON "payslip_lines"
  FOR EACH ROW EXECUTE FUNCTION "payslip_lines_into_open_period"();--> statement-breakpoint

CREATE FUNCTION "pay_corrections_in_open_period"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM "require_open_period"(OLD."period_id");
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  PERFORM "require_open_period"(NEW."period_id");
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "pay_corrections_open_period" BEFORE INSERT OR UPDATE OR DELETE ON "pay_corrections"
  FOR EACH ROW EXECUTE FUNCTION "pay_corrections_in_open_period"();
