import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkTestChanges, hasChangedExpectations } from './test-changes.ts'

const spec = (value: number): string => `it('sum', () => { expect(sum()).toBe(${value}) })`
let repository = ''

/** Never touches the real repository, even when `GIT_DIR` is inherited from a rebase or a hook. */
function git(...args: string[]): void {
  execFileSync('git', ['--git-dir=.git', '--work-tree=.', ...args], { cwd: repository })
}

function commit(files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(repository, name), content)
  }
  const identity = ['-c', 'user.name=check', '-c', 'user.email=check@localhost']
  git('add', '-A')
  git(...identity, 'commit', '-qm', 'step')
}

function createRepository(): void {
  repository = mkdtempSync(join(tmpdir(), 'test-changes-'))
  git('init', '-q')
  mkdirSync(join(repository, 'docs'))
  commit({ 'sum.test.ts': spec(1) })
}

afterEach(() => {
  vi.unstubAllEnvs()
  if (repository) rmSync(repository, { recursive: true, force: true })
  repository = ''
})

describe('expectation changes', () => {
  it('ignores formatting, added tests and added table rows', () => {
    const before = "it.each([[1, 2]])('a', () => expect(x).toEqual({ a: 1 }))"
    const after = `it.each([[1, 2], [3, 4]])('b', () =>
      expect(x).toEqual({
        a: 1,
      }))
    it('c', () => expect(y).toBe(2))`
    expect(hasChangedExpectations(before, after)).toBe(false)
  })

  it('detects a changed value in a multi-line expectation and a changed table row', () => {
    expect(hasChangedExpectations('expect(x).toEqual({\n a: 1 })', 'expect(x).toEqual({ a: 2 })'))
      .toBe(true)
    expect(hasChangedExpectations('it.each([[1, 2]])()', 'it.each([[1, 3]])()')).toBe(true)
  })

  it('requires a journal entry before and after the commit', () => {
    createRepository()
    writeFileSync(join(repository, 'sum.test.ts'), spec(2))
    expect(checkTestChanges(repository)).toHaveLength(1)
    commit({})
    expect(checkTestChanges(repository)).toHaveLength(1)
  })

  it('leaves the repository named by an inherited GIT_DIR alone', () => {
    const victim = mkdtempSync(join(tmpdir(), 'test-changes-victim-'))
    execFileSync('git', ['init', '-q', victim])
    vi.stubEnv('GIT_DIR', join(victim, '.git'))
    createRepository()
    expect(checkTestChanges(repository)).toEqual([])
    vi.unstubAllEnvs()
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: victim, encoding: 'utf8' }).trim()
    expect(git('rev-list', '--all', '--count')).toBe('0')
    expect(git('config', 'core.bare')).toBe('false')
    rmSync(victim, { recursive: true, force: true })
  })

  it('accepts a change committed together with the journal entry', () => {
    createRepository()
    commit({ 'sum.test.ts': spec(2), 'docs/test-changes.md': 'sum: 1 -> 2' })
    expect(checkTestChanges(repository)).toEqual([])
  })
})
