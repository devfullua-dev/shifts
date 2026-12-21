const kebabPart = /^[a-z0-9]+(-[a-z0-9]+)*$/
const conventionalNames = new Set(['README.md', 'Dockerfile'])
const generatedDirectories = ['packages/db/src/sql/migrations/']
const sourceFile = /\.(ts|tsx|js|jsx|mjs|cjs)$/
const suppressions = ['eslint-' + 'disable', '@ts-' + 'ignore', '@ts-' + 'expect-error', '@ts-' + 'nocheck']
const workspaces = ['apps/web', 'apps/api', 'apps/worker']
  .concat(['packages/contracts', 'packages/domain', 'packages/db'])

function isKebab(segment: string): boolean {
  if (conventionalNames.has(segment)) return true
  // Next.js writes dynamic segments as [name] and route groups as (name).
  const name = segment
    .replace(/^\./, '')
    .replace(/^\[{1,2}(\.\.\.)?(.+?)\]{1,2}$/, '$2')
    .replace(/^\((.+)\)$/, '$1')
  return name.split('.').every((part) => kebabPart.test(part))
}

export function checkFileNames(files: string[]): string[] {
  return files
    .filter((file) => !generatedDirectories.some((directory) => file.startsWith(directory)))
    .filter((file) => !file.split('/').every(isKebab))
    .map((file) => `${file}: file names must be kebab-case`)
}

export function checkStructure(files: string[]): string[] {
  return files
    .filter((file) => {
      if (/^(apps|packages)\//.test(file)) {
        return !workspaces.some((workspace) => file.startsWith(`${workspace}/`))
      }
      return file !== 'package.json' && file.endsWith('/package.json')
    })
    .map((file) => `${file}: only the six fixed apps and packages are allowed`)
}

export function checkSuppressions(file: string, content: string): string[] {
  if (!sourceFile.test(file)) return []
  return suppressions
    .filter((marker) => content.includes(marker))
    .map((marker) => `${file}: "${marker}" is forbidden`)
}
