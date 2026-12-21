import { execFileSync } from 'node:child_process'

const types = 'build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test'
const subject = new RegExp(`^(${types})(\\([a-z0-9-]+\\))?!?: \\S`)
const maxChangedLines = 500
const uncounted = [
  /^pnpm-lock\.yaml$/,
  /^packages\/db\/src\/sql\/migrations\/meta\//,
  /(^|\/)openapi\.json$/,
]
const migrations = 'packages/db/src/sql/migrations/'
/** drizzle-kit writes no header of its own except into the files meant for hand-written SQL. */
const customHeader = '-- Custom SQL migration file'

export interface Commit {
  subject: string
  identity: string
  rootIdentity: string
  changes: { file: string; lines: number; generated: boolean }[]
}

export const isGeneratedMigration = (file: string, content: string): boolean =>
  file.startsWith(migrations) && !content.startsWith(customHeader)

export function checkCommit(commit: Commit): string[] {
  const errors: string[] = []
  if (!subject.test(commit.subject)) {
    errors.push(`commit "${commit.subject}": not a Conventional Commit`)
  }
  if (commit.identity !== commit.rootIdentity) {
    errors.push(`commit author or committer differs from ${commit.rootIdentity}`)
  }
  const lines = commit.changes
    .filter((change) => !change.generated && !uncounted.some((rule) => rule.test(change.file)))
    .reduce((sum, change) => sum + change.lines, 0)
  if (lines > maxChangedLines) errors.push(`commit changes ${lines} lines, limit ${maxChangedLines}`)
  return errors
}

const git = (root: string, args: string[]): string =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim()

export function readHeadCommit(root: string): Commit {
  const format = '%an <%ae>|%cn <%ce>'
  const [rootCommit = ''] = git(root, ['rev-list', '--max-parents=0', 'HEAD']).split('\n')
  const [author = ''] = git(root, ['log', '-1', `--format=${format}`, rootCommit]).split('|')
  const numstat = git(root, ['show', '--numstat', '--format=', '--no-renames', 'HEAD'])
  const changes = numstat
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [added, removed, file = ''] = line.split('\t')
      const generated =
        file.startsWith(migrations) && isGeneratedMigration(file, git(root, ['show', `HEAD:${file}`]))
      return { file, lines: (Number(added) || 0) + (Number(removed) || 0), generated }
    })
  return {
    subject: git(root, ['log', '-1', '--format=%s']),
    identity: git(root, ['log', '-1', `--format=${format}`]),
    rootIdentity: `${author}|${author}`,
    changes,
  }
}
