import type { Rule, RuleKind } from '@shifts/contracts'

/** Stage 1 values for tests. The application reads its rules from the database. */
const values: Record<RuleKind, number> = {
  min_shift_minutes: 240,
  max_shift_minutes: 720,
  min_rest_minutes: 660,
  max_consecutive_days: 6,
  max_week_minutes: 2880,
  overtime_week_minutes: 2400,
  adult_age: 18,
  minor_night_start: 1320,
  minor_night_end: 360,
  minor_max_day_minutes: 480,
  night_start: 1320,
  night_end: 360,
  night_premium_percent: 20,
  holiday_percent: 200,
  overtime_percent: 150,
  early_punch_minutes: 15,
  late_grace_minutes: 5,
  no_show_minutes: 30,
  auto_out_minutes: 120,
  swap_expiry_minutes: 720,
  break_after_minutes: 360,
  break_minutes: 0,
  // Longer than any local day, so stage 1 has no daily overtime.
  overtime_day_minutes: 1500,
}

export const testRules: Rule[] = Object.entries(values).map(([kind, value]) => ({
  kind: kind as RuleKind,
  country: null,
  validFrom: '2020-01-01',
  value,
}))
