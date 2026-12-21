/** The test of the scenario: a 5xx fails it, and every page it opens can be checked by axe. */
import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test'

export { expect }

function watch(context: BrowserContext, failures: string[]): void {
  context.on('response', (response) => {
    if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`)
  })
}

export const test = base.extend<{ visit: () => Promise<Page> }>({
  /** Opens a new browser of one person, without JavaScript unless the grid needs it. */
  visit: async ({ browser }, use) => {
    const failures: string[] = []
    const contexts: BrowserContext[] = []
    await use(async () => {
      const context = await browser.newContext()
      contexts.push(context)
      watch(context, failures)
      return context.newPage()
    })
    await Promise.all(contexts.map((context) => context.close()))
    expect(failures, 'no response may be a 5xx').toEqual([])
  },
})

/**
 * axe needs scripts, so a page seen without JavaScript is opened again with them, under the same
 * session, and checked there.
 */
export async function expectAccessible(page: Page): Promise<void> {
  const browser = page.context().browser()
  if (!browser) throw new Error('The page has no browser')
  const context = await browser.newContext({
    javaScriptEnabled: true,
    storageState: await page.context().storageState(),
  })
  const copy = await context.newPage()
  await copy.goto(page.url())
  const { violations } = await new AxeBuilder({ page: copy }).analyze()
  await context.close()
  expect(
    violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html}`),
    `axe on ${new URL(page.url()).pathname}`,
  ).toEqual([])
}
