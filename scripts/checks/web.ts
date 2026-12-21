import ts from 'typescript'

/** Attributes whose value a person reads or hears. */
const spoken = new Set(['alt', 'title', 'placeholder', 'label', 'aria-label', 'aria-description'])
const hasLetters = /\p{L}/u

/** Interface text belongs to the message files only. */
export function checkJsxText(file: string, content: string): string[] {
  if (!file.startsWith('apps/web/') || !file.endsWith('.tsx')) return []
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []
  const report = (text: string) => {
    if (hasLetters.test(text)) found.push(`${file}: text "${text.trim()}" must come from messages`)
  }
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) report(node.text.replace(/&\w+;/g, ''))
    if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteralLike(node.expression)) {
      const inElement = ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)
      if (inElement) report(node.expression.text)
    }
    if (ts.isJsxAttribute(node) && spoken.has(node.name.getText(source))) {
      const value = node.initializer
      if (value && ts.isStringLiteral(value)) report(value.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** Data is read by Server Components; the web has no use for effects at all. */
export function checkEffects(file: string, content: string): string[] {
  if (!file.startsWith('apps/web/') || !/\.(ts|tsx|js)$/.test(file)) return []
  return /\buse(Layout|Insertion)?Effect\b/.test(content) ? [`${file}: effects are forbidden`] : []
}

const keysOf = (value: unknown, prefix: string): string[] => {
  if (typeof value === 'string') return value.trim() === '' ? [] : [prefix]
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    keysOf(child, prefix ? `${prefix}.${key}` : key),
  )
}

/** Both languages say the same things: equal keys and no empty text. */
export function checkMessages(uk: string, pl: string): string[] {
  const [ukKeys, plKeys] = [uk, pl].map((text) => new Set(keysOf(JSON.parse(text), '')))
  return [
    ...[...ukKeys!].filter((key) => !plKeys!.has(key)).map((key) => `pl.json: no text for ${key}`),
    ...[...plKeys!].filter((key) => !ukKeys!.has(key)).map((key) => `uk.json: no text for ${key}`),
  ]
}
