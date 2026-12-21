import { describe, expect, it } from 'vitest'
import { checkFileNames, checkStructure, checkSuppressions } from './files.ts'

describe('file checks', () => {
  it('accepts kebab-case, dotfiles, route segments and tool names', () => {
    const files = ['.env.example', 'apps/web/app/manager/[point]/page.tsx', 'README.md']
    expect(checkFileNames(files)).toEqual([])
  })

  it('accepts a route group of Next.js', () => {
    expect(checkFileNames(['apps/web/app/(staff)/page.tsx'])).toEqual([])
  })

  it('rejects camelCase and snake_case names', () => {
    expect(checkFileNames(['apps/api/src/shiftService.ts', 'docs/my_notes.md'])).toHaveLength(2)
  })

  it('rejects extra apps, packages and manifests', () => {
    const files = ['apps/admin/src/main.ts', 'packages/utils/index.ts', 'e2e/package.json']
    expect(checkStructure(files)).toHaveLength(3)
    expect(checkStructure(['package.json', 'apps/api/src/main.ts'])).toEqual([])
  })

  it('finds suppression comments only in source files', () => {
    const comment = '// eslint-' + 'disable-next-line'
    expect(checkSuppressions('a.ts', comment)).toHaveLength(1)
    expect(checkSuppressions('docs/a.md', comment)).toEqual([])
  })
})
