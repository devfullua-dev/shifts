import { matchesGlob } from 'node:path'
import {
  clockFiles,
  configFiles,
  defaultExportFiles,
  rawSqlFiles,
  redisFiles,
  timeZoneFiles,
} from './exceptions.ts'

interface Ban {
  label: string
  pattern: RegExp
  allowedIn: string[]
}

const bans: Ban[] = [
  { label: 'focused or skipped test', pattern: /\.(only|skip|skipIf|runIf|todo)\s*[.(]/ },
  { label: 'fixme test', pattern: /test\.fixme/ },
  { label: 'explicit any', pattern: /(:|\bas\b|<|\|)\s*any\b/ },
  { label: 'current date outside the clock', pattern: /new\s+Date\s*\(/, allowedIn: clockFiles },
  { label: 'current time outside the clock', pattern: /Date\.now\s*\(/, allowedIn: clockFiles },
  { label: 'environment outside config', pattern: /process\.env/, allowedIn: configFiles },
  { label: 'zone library outside the time module', pattern: /from\s+['"]@date-fns\/tz/, allowedIn: timeZoneFiles },
  {
    label: 'raw SQL outside the sql directory',
    pattern: /(^|[^`\w.])sql(<[^>\n]*>)?(`|\.raw\()/m,
    allowedIn: rawSqlFiles,
  },
  {
    label: 'Redis client outside the Redis module',
    pattern: /(from\s+|import\(\s*|require\(\s*)['"](ioredis|redis)['"]/,
    allowedIn: redisFiles,
  },
  { label: 'default export', pattern: /export\s+default\b/, allowedIn: defaultExportFiles },
].map((ban) => ({ allowedIn: [], ...ban }))

const sourceFile = /\.(ts|tsx|js|jsx|mjs|cjs)$/

/** Raw text scan: the assignment is verified by searching files, not only by parsing them. */
export function checkBannedText(file: string, content: string): string[] {
  if (!sourceFile.test(file)) return []
  return bans
    .filter((ban) => !ban.allowedIn.some((glob) => matchesGlob(file, glob)))
    .filter((ban) => ban.pattern.test(content))
    .map((ban) => `${file}: ${ban.label} is forbidden`)
}
