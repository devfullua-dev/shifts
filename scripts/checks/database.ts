import { execFileSync } from 'node:child_process'
import { cpSync, readdirSync, rmSync } from 'node:fs'

const schemaDirectory = 'packages/db/src/schema/'
const migrations = 'packages/db/src/sql/migrations'

const forbiddenColumns: { label: string; inSchema: RegExp; inSql: RegExp }[] = [
  {
    label: 'money must be an integer',
    inSchema: /\b(real|doublePrecision|numeric|decimal)\s*\(/,
    inSql: /\b(real|double precision|numeric|decimal|money|float[48]?)\b/i,
  },
  {
    label: 'time must be timestamptz or date',
    inSchema: /\b(time|timestamp)\s*\(/,
    inSql: /\btimestamp\b(?! with time zone)|"\s+time\b/i,
  },
]

/** Money and time column types, both where they are declared and where they are created. */
export function checkColumnTypes(file: string, content: string): string[] {
  const isSchema = file.startsWith(schemaDirectory)
  const isMigration = file.startsWith(`${migrations}/`) && file.endsWith('.sql')
  if (!isSchema && !isMigration) return []
  const text = isMigration ? content.replace(/--.*$/gm, '') : content
  return forbiddenColumns
    .filter((rule) => (isSchema ? rule.inSchema : rule.inSql).test(text))
    .map((rule) => `${file}: ${rule.label}`)
}

/** `git diff --name-status` of the migrations: everything but a new file and the journal. */
export function editedMigrations(nameStatus: string): string[] {
  return nameStatus
    .split('\n')
    .map((line) => line.split('\t'))
    .filter(([status, file = '']) => status && status !== 'A' && !file.endsWith('_journal.json'))
    .map(([, file]) => `${file}: an existing migration must not change, add a new one`)
}

/** The uncommitted changes and the last commit, so that history replay is covered. */
export function checkMigrationsUntouched(root: string): string[] {
  const git = (...args: string[]): string =>
    execFileSync('git', ['--git-dir=.git', '--work-tree=.', ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  const diff = (...range: string[]) =>
    git('diff', '--name-status', '--no-renames', ...range, '--', migrations)
  const commits = git('rev-list', '--max-count=2', 'HEAD').trim().split('\n')
  return [
    ...editedMigrations(diff('HEAD')),
    ...(commits.length > 1 ? editedMigrations(diff('HEAD~1', 'HEAD')) : []),
  ]
}

/** Generates into a copy: a new file there means the schema changed without a migration. */
export function checkMigrationsCurrent(root: string): string[] {
  const workspace = `${root}/packages/db`
  const copy = 'node_modules/.cache/migration-check'
  const sqlFiles = () => readdirSync(`${workspace}/${copy}`).filter((file) => file.endsWith('.sql'))
  rmSync(`${workspace}/${copy}`, { recursive: true, force: true })
  cpSync(`${root}/${migrations}`, `${workspace}/${copy}`, { recursive: true })
  const before = sqlFiles().length
  const output = execFileSync(
    process.execPath,
    ['node_modules/drizzle-kit/bin.cjs', 'generate', '--dialect', 'postgresql']
      .concat(['--schema', './src/schema', '--out', copy, '--casing', 'snake_case']),
    { cwd: workspace, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 },
  )
  const changed = sqlFiles().length !== before || !output.includes('No schema changes')
  rmSync(`${workspace}/${copy}`, { recursive: true, force: true })
  return changed ? [`${migrations}: out of date, run pnpm db:generate`] : []
}
