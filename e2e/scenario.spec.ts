/**
 * The scenario of the assignment against the composed stack. JavaScript is on only for the week
 * grid. The week that is filled is the next one; the late punch needs a shift that starts in a
 * minute, so it is added to the current week by the time of the server.
 */
import type { Page } from '@playwright/test'
import {
  accountant,
  baristas,
  localDate,
  localTime,
  manager,
  monday,
  open,
  outcome,
  saved,
  signIn,
  weekDays,
} from './support/site.ts'
import { expect, expectAccessible, test } from './support/test.ts'

type Visit = () => Promise<Page>

const minuteMs = 60_000
const shiftMs = 4 * 60 * minuteMs
/** Past the five minutes of grace of the seed rules. */
const lateMs = 6 * minuteMs

async function addLateShift(grid: Page, week: string, now: number) {
  // Lateness counts from the assignment when it comes after the start, so the shift is given
  // before it starts and the punch waits.
  const start = Math.ceil(now / minuteMs + 1) * minuteMs
  for (const person of baristas) {
    await grid.goto(week)
    await grid.getByRole('textbox', { name: 'Дата' }).fill(localDate(start))
    await grid.getByRole('textbox', { name: 'Початок' }).fill(localTime(start))
    await grid
      .getByRole('textbox', { name: 'Кінець' })
      .fill(localTime(start + shiftMs))
    await grid.getByRole('combobox', { name: 'Працівник' }).selectOption({ label: person.name })
    await grid.getByRole('button', { name: 'Додати зміну' }).click()
    if (await outcome(grid)) {
      const [, month, day] = localDate(start).split('-')
      // Past weeks hold shifts at the same hour, so the row is told apart by its day too.
      const row = new RegExp(`${day}\\.${month}, ${localTime(start)}–.*${person.name}`)
      return { ...person, row, lateFrom: start + lateMs }
    }
  }
  throw new Error(
    'No barista may take a shift that has just started: the evening shifts of the seed keep everybody ' +
      'resting until about eleven in the morning, so the scenario needs the daytime of the point',
  )
}

async function publish(grid: Page, week: string): Promise<void> {
  await grid.goto(week)
  await grid.getByRole('button', { name: 'Заповнити чернетку' }).click()
  await expect(saved(grid)).toBeVisible()
  await grid.goto(week)
  await grid.getByRole('button', { name: 'Опублікувати' }).click()
  await expect(saved(grid)).toBeVisible()
  await expect(grid.getByRole('button', { name: 'Опублікувати' })).toHaveCount(0)
  await expectAccessible(grid)
}

/** Offers a shift of the filled week until a colleague can take it within the rules. */
async function agreeSwap(visit: Visit, days: RegExp) {
  for (const from of baristas) {
    const giver = await visit()
    await signIn(giver, from.name)
    await expectAccessible(giver)
    const offer = giver.getByRole('button', { name: /^Запропонувати обмін/ })
    const item = giver.getByRole('listitem').filter({ has: offer, hasText: days }).first()
    if ((await item.count()) === 0) continue
    const shift = await item.getByRole('paragraph').first().innerText()
    for (const to of baristas.filter((person) => person !== from)) {
      await giver.goto('/schedule')
      const mine = giver.getByRole('listitem', { name: shift, exact: true }).first()
      const colleague = mine.getByRole('combobox', { name: 'Кому віддати' })
      if ((await colleague.getByRole('option', { name: to.name }).count()) === 0) continue
      await colleague.selectOption({ label: to.name })
      await mine.getByRole('button', { name: /^Запропонувати обмін/ }).click()
      if (!(await outcome(giver))) continue
      const taker = await visit()
      await signIn(taker, to.name)
      const incoming = taker.getByRole('listitem').filter({ hasText: shift })
      await incoming.getByRole('button', { name: /^Погодитися/ }).click()
      if (await outcome(taker)) return { from: from.name, to: to.name, shift }
      await giver.goto('/schedule')
      await giver.getByRole('button', { name: /^Скасувати/ }).first().click()
      await expect(saved(giver)).toBeVisible()
    }
  }
  throw new Error('No pair of baristas can swap a shift of the filled week')
}

const amount = (text: string): number => Number(text.replace('−', '-').replace(/[^\d-]/g, ''))

/** Every payslip adds up: its lines give its total. */
async function expectPayslips(page: Page): Promise<void> {
  const slips = await page.getByRole('table').all()
  expect(slips.length).toBeGreaterThan(0)
  for (const slip of slips) {
    const rows = (await slip.getByRole('row').all()).slice(1)
    const amounts = await Promise.all(
      rows.map(async (row) => amount(await row.getByRole('cell').last().innerText())),
    )
    const total = amounts.pop()
    expect(total).toBeGreaterThan(0)
    expect(amounts.reduce((sum, value) => sum + value, 0)).toBe(total)
  }
}

async function expectNotices(visit: Visit, name: string, title: string): Promise<void> {
  const page = await visit()
  await signIn(page, name)
  await open(page, 'Сповіщення')
  await expect(page.getByRole('listitem').filter({ hasText: title })).toHaveCount(1)
}

test('a week is filled, published, swapped, worked and paid', async ({ browser, visit }) => {
  test.setTimeout(600_000)
  const boss = await visit()
  const now = await signIn(boss, manager)
  await expectAccessible(boss)
  const home = await boss.getByRole('link', { name: 'Тиждень точки' }).getAttribute('href')
  const point = home?.split('/')[2] ?? ''
  const current = monday(localDate(now + 2 * minuteMs))
  const next = monday(localDate(Date.parse(current) + 9 * 86_400_000))

  const scripted = await browser.newContext({
    javaScriptEnabled: true,
    storageState: await boss.context().storageState(),
  })
  const grid = await scripted.newPage()
  const serverErrors: string[] = []
  grid.on('response', (response) => {
    if (response.status() >= 500) serverErrors.push(response.url())
  })
  const late = await test.step('the manager publishes two weeks in the grid', async () => {
    const added = await addLateShift(grid, `/manager/${point}/week/${current}`, now)
    await publish(grid, `/manager/${point}/week/${current}`)
    await publish(grid, `/manager/${point}/week/${next}`)
    return added
  })
  await scripted.close()
  expect(serverErrors).toEqual([])

  const swap = await test.step('an employee offers a swap and a colleague agrees', () =>
    agreeSwap(visit, weekDays(next)))

  await test.step('the manager approves it', async () => {
    await open(boss, 'Запити')
    const request = boss.getByRole('listitem').filter({ hasText: swap.shift })
    await request.getByRole('button', { name: /^Одобрити/ }).click()
    await expect(saved(boss)).toBeVisible()
    await expectAccessible(boss)
  })

  await test.step('the late employee punches in at the kiosk', async () => {
    const kiosk = await visit()
    const serverTime = async () => {
      const response = await kiosk.goto(`/kiosk/${point}`)
      return Date.parse(response?.headers()['date'] ?? '')
    }
    await expect
      .poll(serverTime, { timeout: 2 * lateMs, intervals: [5000] })
      .toBeGreaterThan(late.lateFrom)
    await expectAccessible(kiosk)
    await kiosk.getByRole('textbox', { name: 'PIN-код' }).fill(late.pin)
    await kiosk.getByRole('button', { name: 'Прихід' }).click()
    await expect(kiosk.getByRole('status')).toContainText(`${late.name}: прихід відмічено`)
    await open(boss, 'Табель')
    const row = boss.getByRole('listitem', { name: late.row })
    await expect(row).toContainText('Запізнення')
  })

  await test.step('the accountant closes November and the payslips add up', async () => {
    const office = await visit()
    await signIn(office, accountant)
    await expectAccessible(office)
    await office.getByRole('link', { name: 'Київ-Поділ, 2026-11' }).click()
    await expectAccessible(office)
    await office.getByRole('button', { name: 'Закрити період' }).click()
    await expect(saved(office)).toBeVisible()
    await expect(office.getByRole('button', { name: 'Закрити період' })).toHaveCount(0)
    await expectPayslips(office)
    await expectAccessible(office)
    const [download] = await Promise.all([
      office.waitForEvent('download'),
      office.getByRole('link', { name: 'Завантажити CSV' }).click(),
    ])
    expect(await download.failure()).toBeNull()
  })

  await test.step('everyone concerned is told exactly once', async () => {
    await expectNotices(visit, swap.from, 'Обмін одобрено')
    await expectNotices(visit, swap.to, 'Обмін одобрено')
    await expectNotices(visit, swap.from, 'Обмін чекає на рішення')
  })
})
