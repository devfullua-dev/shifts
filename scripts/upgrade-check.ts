/**
 * `pnpm upgrade-check`: starts the stack of the tag v1.0.0, works with it, then starts this checkout
 * over the same volumes with `docker compose up --build` and checks that nothing was lost: the session
 * still signs in, a closed period is unchanged, the people are the same, and the rules of stage 2 arrived.
 * Also the stage 2 transition on live data: a week published under the rules of stage 1 that breaks the
 * rest of Warsaw from 2027-03-01 keeps every shift and holder, is listed as violations and blocks the
 * publishing of the next week, an open period is recalculated the same way every time, and the rules
 * that v1.0.0 left in Redis do not turn the timesheet, the calculation or the grid into a 5xx.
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

const redis = (...args: string[]): string =>
  compose(root, ['exec', '-T', 'redis', 'redis-cli', ...args]).trim()
/** The rules where v1.0.0 keeps them; the release of stage 2 must not read this key. */
const oldRulesKey = 'shifts:cache:rules'
const march = '2027-03-01'
const nextWeek = '2027-03-08'

interface Warsaw {
  pointId: string
  managerId: string
  employeeId: string
  position: string
}

const warsawPeople = (): Warsaw => {
  const [pointId, managerId] = sql(
    `select p.id || '|' || u.id from points p join users u on u.managed_point_id = p.id
     where p.time_zone = 'Europe/Warsaw' order by p.code limit 1`,
  ).split('|')
  const [employeeId, position] = sql(
    `select e.id || '|' || r.position from employees e
     join employee_points ep on ep.employee_id = e.id and ep.point_id = '${pointId}'
     join rates r on r.employee_id = e.id
     where e.birth_date < '2000-01-01'
       and not exists (select 1 from unavailability a where a.employee_id = e.id)
     order by e.id limit 1`,
  ).split('|')
  ok(pointId && managerId && employeeId && position, 'The seed has no Warsaw manager and adult employee')
  return { pointId, managerId, employeeId, position }
}

async function signIn(userId: string): Promise<string> {
  const session = await call('/auth/session', { method: 'POST', body: { userId } })
  strictEqual(session.status, 200)
  return session.cookie
}

/** Two shifts with eleven and a half hours of rest: allowed under stage 1, broken from March 2027. */
async function publishStageOneWeek(who: Warsaw, cookie: string): Promise<void> {
  const base = `/points/${who.pointId}/weeks/${march}`
  const shift = (date: string, startTime: string, endTime: string) => ({
    position: who.position,
    date,
    startTime,
    endTime,
    employeeId: who.employeeId,
  })
  for (const [index, body] of [
    shift('2027-03-01', '12:00', '20:00'),
    shift('2027-03-02', '07:30', '15:30'),
  ].entries()) {
    const created = await call(`${base}/shifts`, { method: 'POST', cookie, body, key: `upgrade-check-shift-${index}` })
    strictEqual(created.status, 200, `v1.0.0 refused a shift: ${JSON.stringify(created.body)}`)
  }
  const published = await call(`${base}/publish`, { method: 'POST', cookie, key: 'upgrade-check-publish' })
  strictEqual(published.status, 200, `v1.0.0 refused to publish: ${JSON.stringify(published.body)}`)
}

const weekRows = (who: Warsaw): string =>
  sql(
    `select s.id, a.employee_id, s.starts_at, s.ends_at, s.cancelled_at, w.status from shifts s
     join weeks w on w.id = s.week_id join assignments a on a.shift_id = s.id
     where w.point_id = '${who.pointId}' and w.week_start = '${march}' order by s.starts_at, s.id`,
  )
const totals = (): string =>
  sql('select (select count(*) from shifts) || \'/\' || (select count(*) from assignments) || \'/\' || (select count(*) from weeks)')

/** The answers that took a 500 when the rules of v1.0.0 stayed in the cache. */
async function openScreens(who: Warsaw, manager: string, accountant: string) {
  const grid = await call(`/points/${who.pointId}/weeks/${march}`, { cookie: manager })
  const timesheet = await call(`/points/${who.pointId}/timesheet?from=${march}&to=2027-03-07`, { cookie: manager })
  const period = await call(`/payroll/${who.pointId}/2027-03`, { cookie: accountant })
  for (const [name, answer] of [['grid', grid], ['timesheet', timesheet], ['calculation', period]] as const) {
    strictEqual(answer.status, 200, `The ${name} answered ${answer.status} after the upgrade`)
  }
  return { grid: grid.body as { shifts: { id: string; violations: string[] }[] }, period: period.body }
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
  const warsaw = warsawPeople()
  const manager = await signIn(warsaw.managerId)
  await publishStageOneWeek(warsaw, manager)
  // Warm the cache of the rules, then keep it past the build: a cache that outlives the swap is the case to survive.
  strictEqual((await call(`/points/${warsaw.pointId}/weeks/${march}`, { cookie: manager })).status, 200)
  ok(redis('exists', oldRulesKey) === '1', 'v1.0.0 did not cache the rules in Redis')
  redis('expire', oldRulesKey, '3600')
  const weekBefore = weekRows(warsaw)
  const totalsBefore = totals()

  compose(root, ['up', '--build', '--detach', '--wait'])
  await waitForApi()

  const session = await call('/auth/session', { cookie: before.cookie })
  strictEqual(session.status, 200, 'The session of v1.0.0 must survive the upgrade')
  strictEqual((session.body as { id: string }).id, before.userId)
  deepStrictEqual((await call(period.path, { cookie: before.cookie })).body, period.detail)
  deepStrictEqual((await call('/auth/users')).body, before.users)
  strictEqual(sql('select count(*) from points'), points)
  ok(Number(sql("select count(*) from rules where valid_from = '2027-03-01'")) > 0)

  // Stage 2 on the data that lived through the upgrade: nothing is removed or moved.
  strictEqual(weekRows(warsaw), weekBefore, 'The published week changed during the upgrade')
  strictEqual(totals(), totalsBefore, 'Shifts, assignments or weeks were added or removed by the upgrade')
  strictEqual(redis('exists', oldRulesKey), '1', 'The rules of v1.0.0 must still be in Redis for this check')
  const accountant = (await signInAccountant()).cookie
  const screens = await openScreens(warsaw, manager, accountant)
  const ours = new Set(weekBefore.split('\n').map((row) => row.split('|')[0]))
  ok(
    screens.grid.shifts.filter((item) => ours.has(item.id)).every((item) => item.violations.includes('rest')),
    'The grid does not show the rest violation of the published week',
  )
  const listed = await call(`/points/${warsaw.pointId}/violations`, { cookie: manager })
  strictEqual(listed.status, 200)
  const standing = (listed.body as { violations: { code: string; shiftId: string; employeeId: string }[] }).violations
  deepStrictEqual(
    standing.filter((item) => ours.has(item.shiftId)).map((item) => [item.code, item.employeeId]),
    [['rest', warsaw.employeeId], ['rest', warsaw.employeeId]],
    'The violations are not listed for both shifts',
  )
  ok(redis('exists', 'shifts:cache:v2:rules') === '1', 'The new release does not keep its rules under its own key')

  // The next week of the point cannot be published until the violations are gone.
  const next = `/points/${warsaw.pointId}/weeks/${nextWeek}`
  const body = { position: warsaw.position, date: nextWeek, startTime: '10:00', endTime: '18:00', employeeId: warsaw.employeeId }
  strictEqual((await call(`${next}/shifts`, { method: 'POST', cookie: manager, body, key: 'upgrade-check-next' })).status, 200)
  const blocked = await call(`${next}/publish`, { method: 'POST', cookie: manager, key: 'upgrade-check-blocked' })
  strictEqual(blocked.status, 409)
  const reasons = (blocked.body as { violations: { code: string }[] }).violations
  ok(reasons.some((item) => item.code === 'rest'), 'The publishing was refused for another reason')
  strictEqual(sql(`select status from weeks where point_id = '${warsaw.pointId}' and week_start = '${nextWeek}'`), 'draft')
  strictEqual(weekRows(warsaw), weekBefore, 'Publishing was refused but still changed the standing week')

  // An open period is recalculated, the same way each time.
  const open = (await call('/payroll', { cookie: accountant })).body as { periods: Period[] }
  const current = open.periods.find((period) => period.status === 'open')
  ok(current, 'There is no open period')
  const pathOf = `/payroll/${current.pointId}/${current.month}`
  const first = await call(pathOf, { cookie: accountant })
  strictEqual(first.status, 200)
  deepStrictEqual((await call(pathOf, { cookie: accountant })).body, first.body)
  console.log('upgrade-check: the data of v1.0.0 survived the upgrade')
} finally {
  compose(root, ['down', '--volumes'])
  run(root, 'git', ['worktree', 'remove', '--force', oldTree])
}
