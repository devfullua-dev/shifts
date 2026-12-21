import { describe, expect, it } from 'vitest'
import { checkCommit, isGeneratedMigration, type Commit } from './commits.ts'

const identity = 'a <a@localhost>|a <a@localhost>'
const commit = (patch: Partial<Commit>): Commit => ({
  subject: 'feat(domain): add rules',
  identity,
  rootIdentity: identity,
  changes: [{ file: 'a.ts', lines: 500, generated: false }],
  ...patch,
})

describe('commit checks', () => {
  it.each(['feat!: drop', 'fix(web): label', 'docs: plan'])('accepts "%s"', (subject) => {
    expect(checkCommit(commit({ subject }))).toEqual([])
  })

  it.each(['add rules', 'feat:rules', 'Feat: rules', 'wip: x'])('rejects "%s"', (subject) => {
    expect(checkCommit(commit({ subject }))).toHaveLength(1)
  })

  it('limits changed lines without counting the lockfile and generated files', () => {
    const changes = [
      { file: 'a.ts', lines: 501, generated: false },
      { file: 'pnpm-lock.yaml', lines: 9000, generated: false },
    ]
    expect(checkCommit(commit({ changes }))).toEqual(['commit changes 501 lines, limit 500'])
    const generated = [{ file: 'm.sql', lines: 900, generated: true }]
    expect(checkCommit(commit({ changes: generated }))).toEqual([])
  })

  it('counts hand-written migrations and not the ones drizzle-kit generated', () => {
    const file = 'packages/db/src/sql/migrations/0001_x.sql'
    expect(isGeneratedMigration(file, 'CREATE TABLE "a" ();')).toBe(true)
    expect(isGeneratedMigration(file, '-- Custom SQL migration file, put your code below! --')).toBe(false)
    expect(isGeneratedMigration('packages/db/src/sql/lock.sql', 'SELECT 1')).toBe(false)
  })

  it('requires the author of the first commit', () => {
    expect(checkCommit(commit({ identity: 'b <b@localhost>|a <a@localhost>' }))).toHaveLength(1)
  })
})
