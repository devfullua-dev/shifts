/**
 * `pnpm upgrade-check`: starts the stack of the tag v1.0.0, works with it, then starts this checkout
 * over the same volumes with `docker compose up --build` and checks that nothing was lost: the session
 * still signs in, a closed period is unchanged, the people are the same, and the rules of stage 2 arrived.
 * Uses its own project and the port 3000 of the balancer, so no other stack may run.
 */
import { execFileSync } from 'node:child_process'
import { deepStrictEqual, ok, strictEqual } from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const baseTag = 'v1.0.0'
const project = 'shifts-upgrade'
const api = 'http://localhost:3000/api'
const month = '2026-11'
const root = process.cwd()

const run = (cwd: string, command: string, args: string[]): string =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const compose = (cwd: string, args: string[]): string =>
  run(cwd, 'docker', ['compose', '-p', project, ...args])
const sql = (query: string): string =>
  compose(root, ['exec', '-T', 'postgres', 'psql', '-U', 'shifts', '-d', 'shifts', '-tAc', query]).trim()

interface Answer {
  status: number
  body: unknown
  cookie: string
}

async function call(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown; key?: string } = {},
): Promise<Answer> {
  const response = await fetch(`${api}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body !== undefined && { 'content-type': 'application/json' }),
      ...(options.cookie && { cookie: options.cookie }),
      ...(options.key && { 'idempotency-key': options.key }),
    },
    ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
  })
  const text = await response.text()
  return {
    status: response.status,
    body: response.headers.get('content-type')?.includes('json') ? (JSON.parse(text) as unknown) : text,
    cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
  }
}

async function waitForApi(): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const answer = await call('/health').catch(() => undefined)
    if (answer?.status === 200) return
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw new Error('The API did not answer on /api/health within two minutes')
}

interface Person {
  id: string
  role: string
}
interface Period {
  pointId: string
  month: string
  status: string
}

async function signInAccountant(): Promise<{ cookie: string; userId: string; users: unknown }> {
  const users = (await call('/auth/users')).body as { users: Person[] }
  const accountant = users.users.find((person) => person.role === 'accountant')
  ok(accountant, 'The seed has no accountant')
  const session = await call('/auth/session', { method: 'POST', body: { userId: accountant.id } })
  strictEqual(session.status, 200)
  return { cookie: session.cookie, userId: accountant.id, users }
}

async function closedPeriod(cookie: string): Promise<{ path: string; detail: unknown }> {
  const listed = (await call('/payroll', { cookie })).body as { periods: Period[] }
  const target = listed.periods.find((period) => period.month === month)
  ok(target, `There is no period ${month} to close`)
  const path = `/payroll/${target.pointId}/${month}`
  const closed = await call(`${path}/close`, { method: 'POST', cookie, key: 'upgrade-check-close' })
  ok([200, 409].includes(closed.status), `Closing ${month} answered ${closed.status}`)
  const detail = await call(path, { cookie })
  strictEqual(detail.status, 200)
  strictEqual((detail.body as Period).status, 'closed')
  return { path, detail: detail.body }
}

const oldTree = mkdtempSync(join(tmpdir(), 'shifts-v1-'))
try {
  run(root, 'git', ['worktree', 'add', '--detach', oldTree, baseTag])
  compose(oldTree, ['up', '--build', '--detach', '--wait'])
  await waitForApi()
  const before = await signInAccountant()
  strictEqual(sql("select count(*) from rules where valid_from = '2027-03-01'"), '0')
  const period = await closedPeriod(before.cookie)
  const points = sql('select count(*) from points')

  compose(root, ['up', '--build', '--detach', '--wait'])
  await waitForApi()

  const session = await call('/auth/session', { cookie: before.cookie })
  strictEqual(session.status, 200, 'The session of v1.0.0 must survive the upgrade')
  strictEqual((session.body as { id: string }).id, before.userId)
  deepStrictEqual((await call(period.path, { cookie: before.cookie })).body, period.detail)
  deepStrictEqual((await call('/auth/users')).body, before.users)
  strictEqual(sql('select count(*) from points'), points)
  ok(Number(sql("select count(*) from rules where valid_from = '2027-03-01'")) > 0)
  console.log('upgrade-check: the data of v1.0.0 survived the upgrade')
} finally {
  compose(root, ['down', '--volumes'])
  run(root, 'git', ['worktree', 'remove', '--force', oldTree])
}
