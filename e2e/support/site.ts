/** The people of the seed and the steps the scenario repeats, all by role and accessible name. */
import type { Page } from '@playwright/test'
import { expect, expectAccessible } from './test.ts'

export const manager = 'Ірина Мельник'
export const accountant = 'Оксана Ткаченко'

/** Adult baristas of Kyiv-Podil with their kiosk PINs from the seed. */
export const baristas = [
  { name: 'Олена Кравчук', pin: '1004' },
  { name: 'Богдан Поліщук', pin: '1005' },
  { name: 'Юлія Марченко', pin: '1007' },
  { name: 'Андрій Шевченко', pin: '1001' },
  { name: 'Марія Коваленко', pin: '1002' },
  { name: 'Дмитро Савченко', pin: '1003' },
]

export const saved = (page: Page) => page.getByRole('status').filter({ hasText: 'Збережено' })

/** Opens the sign-in page, checks it and signs in; answers the time of the server. */
export async function signIn(page: Page, name: string): Promise<number> {
  const response = await page.goto('/')
  await page.getByRole('button', { name: `Увійти як ${name}`, exact: true }).click()
  await expect(page.getByRole('button', { name: 'Вийти' })).toBeVisible()
  return Date.parse(response?.headers()['date'] ?? '')
}

export async function open(page: Page, link: string): Promise<void> {
  await page.getByRole('link', { name: link, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(link)
  await expectAccessible(page)
}

/** The outcome of a form: true when saved, false when refused with a reason. */
export async function outcome(page: Page): Promise<boolean> {
  const done = saved(page)
  await expect(done.or(page.getByRole('alert').filter({ hasText: /\S/ })).first()).toBeVisible()
  return (await done.count()) > 0
}

const zone = 'Europe/Kyiv'
const dayMs = 86_400_000

const format = (instant: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-CA', options).format(instant)

export const localDate = (instant: number): string => format(instant, { timeZone: zone })

export const localTime = (instant: number): string =>
  format(instant, { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** The Monday of the week of a local date; 1 January 1970 was a Thursday. */
export function monday(date: string): string {
  const day = Date.parse(date) / dayMs
  return format((day - ((day + 3) % 7)) * dayMs, { timeZone: 'UTC' })
}

/** The seven days of a week as the pages write them: `28.12`. */
export function weekDays(start: string): RegExp {
  const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => {
    const [, month, day] = format(Date.parse(start) + offset * dayMs, { timeZone: 'UTC' }).split('-')
    return `${day}\\.${month}`
  })
  return new RegExp(days.join('|'))
}
