import { scryptSync } from 'node:crypto'

/**
 * The stored form of a kiosk PIN. It is the same for the same PIN, so the kiosk can look the
 * employee up by PIN alone and the database can keep PINs unique. Four digits can be guessed
 * whatever the hash is, so the protection is the request limit at the entrance, not the salt.
 */
export function hashPin(pin: string): string {
  if (!/^\d{4}$/.test(pin)) throw new RangeError('A PIN is exactly four digits')
  return scryptSync(pin, 'shifts:kiosk-pin', 32).toString('hex')
}
