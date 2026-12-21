import { createHash } from 'node:crypto'

const digest = (key: string): string => createHash('sha256').update(key).digest('hex')

/** A UUID that follows from the key, so every run produces the same rows. */
export function seedId(key: string): string {
  const hex = digest(key)
  const parts = [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`]
  return [...parts, `a${hex.slice(17, 20)}`, hex.slice(20, 32)].join('-')
}

/** A stable number from 0 to `below - 1` for the key, used instead of randomness. */
export const seedNumber = (key: string, below: number): number =>
  Number.parseInt(digest(key).slice(0, 8), 16) % below
