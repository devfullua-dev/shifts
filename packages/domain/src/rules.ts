import { ruleSchema, type Country, type LocalDate, type Rule, type RuleKind } from '@shifts/contracts'

export interface Rulebook {
  /** The value in force for the country on the date; a missing rule is an error. */
  value(kind: RuleKind, country: Country, date: LocalDate): number
}

const latest = (rows: Rule[], date: LocalDate): Rule | undefined =>
  rows.findLast((row) => row.validFrom <= date)

export function createRulebook(rules: readonly Rule[]): Rulebook {
  const rows = rules
    .map((rule) => ruleSchema.parse(rule))
    .sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  const index = new Map<string, Rule[]>()
  for (const rule of rows) {
    const key = `${rule.kind}:${rule.country ?? ''}`
    const list = index.get(key) ?? []
    if (list.at(-1)?.validFrom === rule.validFrom) {
      throw new Error(`Two rules ${key} start on ${rule.validFrom}`)
    }
    index.set(key, [...list, rule])
  }
  return {
    value(kind, country, date) {
      const rule =
        latest(index.get(`${kind}:${country}`) ?? [], date) ??
        latest(index.get(`${kind}:`) ?? [], date)
      if (!rule) throw new Error(`No rule ${kind} for ${country} on ${date}`)
      return rule.value
    },
  }
}
