const headings = ['## Контекст', '## Решение', '## Последствия']
const fileName = /^docs\/adr\/\d{4}-[a-z0-9]+(-[a-z0-9]+)*\.md$/

/** Records must follow the structure named in the assignment. */
export function checkDecisionRecord(file: string, content: string): string[] {
  if (!file.startsWith('docs/adr/')) return []
  const lines = content.split('\n')
  return [
    ...(fileName.test(file) ? [] : [`${file}: expected the NNNN-name.md form`]),
    ...headings
      .filter((heading) => !lines.includes(heading))
      .map((heading) => `${file}: missing heading "${heading}"`),
  ]
}
