import { describe, expect, it } from 'vitest'
import { checkLockedPackages, checkLockfiles, checkManifest } from './versions.ts'

describe('dependency checks', () => {
  it('rejects ranges and forbidden packages', () => {
    const errors = checkManifest('package.json', { dependencies: { axios: '^1.0.0' } })
    expect(errors).toHaveLength(2)
  })

  it('accepts exact versions and allowed workspace links', () => {
    const manifest = {
      name: '@shifts/web',
      dependencies: { zod: '4.6.7', '@shifts/contracts': 'workspace:*' },
    }
    expect(checkManifest('apps/web/package.json', manifest)).toEqual([])
  })

  it('keeps web away from domain and domain away from libraries', () => {
    const web = { name: '@shifts/web', dependencies: { '@shifts/domain': 'workspace:*' } }
    const domain = { name: '@shifts/domain', dependencies: { pino: '10.4.0' } }
    expect(checkManifest('web', web)).toHaveLength(1)
    expect(checkManifest('domain', domain)).toHaveLength(1)
  })

  it('allows exactly one lockfile', () => {
    expect(checkLockfiles(['pnpm-lock.yaml'])).toEqual([])
    expect(checkLockfiles(['pnpm-lock.yaml', 'apps/web/yarn.lock'])).toHaveLength(1)
  })

  it('finds forbidden packages in the lockfile but not per-method lodash builds', () => {
    const lockfile = "  lodash.groupby@4.6.0:\n  '@prisma/client@6.0.0':\n"
    expect(checkLockedPackages(lockfile)).toEqual([
      'pnpm-lock.yaml: @prisma/client is a forbidden dependency',
    ])
  })
})
