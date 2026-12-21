import type { Rule } from '@shifts/contracts'
import type { Executor } from './client.js'
import { rules } from './schema.js'

/** The dated rules in the shape `createRulebook` of the domain accepts. */
export const loadRules = (db: Executor): Promise<Rule[]> =>
  db
    .select({
      kind: rules.kind,
      country: rules.country,
      validFrom: rules.validFrom,
      value: rules.value,
    })
    .from(rules)
