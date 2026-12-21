const dependencyFields = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const

const exactVersion = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

const forbidden = [
  /^prisma$/,
  /^@prisma\//,
  /^typeorm$/,
  /^axios$/,
  /^moment$/,
  /^lodash(-es)?$/,
  /^class-(validator|transformer)$/,
  /^redux$/,
  /^@reduxjs\//,
  /^zustand$/,
  /^@tanstack\/(react-query|query-core)$/,
  /^swr$/,
]

const allowedLocal: Record<string, string[]> = {
  '@shifts/web': ['@shifts/contracts'],
  '@shifts/api': ['@shifts/contracts', '@shifts/domain', '@shifts/db'],
  '@shifts/worker': ['@shifts/contracts', '@shifts/domain', '@shifts/db'],
  '@shifts/db': ['@shifts/contracts', '@shifts/domain'],
  '@shifts/domain': ['@shifts/contracts'],
  '@shifts/contracts': [],
}

const domainLibraries = ['date-fns', '@date-fns/tz']

export interface Manifest {
  name?: string
  packageManager?: string
  engines?: { node?: string }
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

export const isForbidden = (name: string): boolean => forbidden.some((rule) => rule.test(name))

export function checkManifest(path: string, manifest: Manifest): string[] {
  const errors: string[] = []
  const owner = manifest.name ?? ''
  for (const field of dependencyFields) {
    for (const [name, version] of Object.entries(manifest[field] ?? {})) {
      const local = name.startsWith('@shifts/')
      if (local ? version !== 'workspace:*' : !exactVersion.test(version)) {
        errors.push(`${path}: ${name} has a non-exact version "${version}"`)
      }
      if (isForbidden(name)) errors.push(`${path}: ${name} is a forbidden dependency`)
      if (local && !(allowedLocal[owner] ?? []).includes(name)) {
        errors.push(`${path}: ${owner} must not depend on ${name}`)
      }
      if (owner === '@shifts/domain' && field === 'dependencies') {
        if (!local && !domainLibraries.includes(name)) {
          errors.push(`${path}: domain must not depend on ${name}`)
        }
      }
    }
  }
  return errors
}

export function checkRootManifest(manifest: Manifest): string[] {
  const errors: string[] = []
  if (!/^pnpm@\d+\.\d+\.\d+$/.test(manifest.packageManager ?? '')) {
    errors.push('package.json: packageManager must pin an exact pnpm version')
  }
  if (!manifest.engines?.node) errors.push('package.json: engines.node is required')
  return errors
}

export function checkLockfiles(files: string[]): string[] {
  const lockfile = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?)$/
  const found = files.filter((file) => lockfile.test(file))
  return found.length === 1 && found[0] === 'pnpm-lock.yaml'
    ? []
    : [`expected only pnpm-lock.yaml, found: ${found.join(', ') || 'nothing'}`]
}

export function checkLockedPackages(lockfile: string): string[] {
  const names = new Set<string>()
  for (const match of lockfile.matchAll(/^ {2}'?((?:@[^/\n]+\/)?[^@\s':]+)@/gm)) {
    if (match[1] && isForbidden(match[1])) names.add(match[1])
  }
  return [...names].map((name) => `pnpm-lock.yaml: ${name} is a forbidden dependency`)
}
