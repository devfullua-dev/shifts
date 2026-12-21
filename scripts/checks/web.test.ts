import { describe, expect, it } from 'vitest'
import { checkEffects, checkJsxText, checkMessages } from './web.ts'

const page = 'apps/web/app/page.tsx'

describe('web checks', () => {
  it('refuses text written into JSX', () => {
    expect(checkJsxText(page, 'export const A = () => <h1>Вхід</h1>')).toHaveLength(1)
    expect(checkJsxText(page, "export const A = () => <p>{'Hello'}</p>")).toHaveLength(1)
    expect(checkJsxText(page, 'export const A = () => <input aria-label="PIN" />')).toHaveLength(1)
  })

  it('accepts translated text, punctuation and technical attributes', () => {
    const source = "export const A = () => <p className=\"error\">{t('a.b')} — {' '}{x}:</p>"
    expect(checkJsxText(page, source)).toEqual([])
  })

  it('refuses effects in the web only', () => {
    const source = 'useEffect(() => {}, [])'
    expect(checkEffects(page, source)).toHaveLength(1)
    expect(checkEffects('apps/api/src/app.ts', source)).toEqual([])
  })

  it('requires the same keys and no empty text in both languages', () => {
    expect(checkMessages('{"a":{"b":"x"}}', '{"a":{"b":"y"}}')).toEqual([])
    expect(checkMessages('{"a":{"b":"x","c":"z"}}', '{"a":{"b":""}}')).toEqual([
      'pl.json: no text for a.b',
      'pl.json: no text for a.c',
    ])
  })
})
