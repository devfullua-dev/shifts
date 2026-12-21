import { describe, expect, it } from 'vitest'
import { checkDecisionRecord } from './adr.ts'

const record = '# 1\n\n## Контекст\n\n## Решение\n\n## Последствия\n'

describe('decision records', () => {
  it('accepts a numbered record with all headings', () => {
    expect(checkDecisionRecord('docs/adr/0001-storage.md', record)).toEqual([])
  })

  it('reports a wrong name and every missing heading', () => {
    expect(checkDecisionRecord('docs/adr/storage.md', '## Контекст')).toHaveLength(3)
  })
})
