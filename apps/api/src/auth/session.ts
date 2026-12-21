import { createHash, randomBytes } from 'node:crypto'
import { sessionCookie, type Role } from '@shifts/contracts'
import { sessions, users, type Executor } from '@shifts/db'
import { and, eq, gt } from 'drizzle-orm'

export interface SessionUser {
  id: string
  name: string
  role: Role
  locale: 'uk' | 'pl'
  managedPointId: string | null
}

/** Long enough to survive an upgrade of a running system. */
export const sessionMs = 30 * 24 * 60 * 60 * 1000

const hash = (token: string): string => createHash('sha256').update(token).digest('hex')

const tokenPattern = /^[A-Za-z0-9_-]{43}$/

/** A missing or damaged cookie is the same as being signed out. */
export function tokenOf(cookieHeader: string | undefined): string | undefined {
  const value = cookieHeader
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookie}=`))
    ?.slice(sessionCookie.length + 1)
  return value !== undefined && tokenPattern.test(value) ? value : undefined
}

export async function openSession(db: Executor, userId: string, now: number): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db
    .insert(sessions)
    .values({ tokenHash: hash(token), userId, createdAt: now, expiresAt: now + sessionMs })
  return token
}

export const closeSession = async (db: Executor, token: string): Promise<void> => {
  await db.delete(sessions).where(eq(sessions.tokenHash, hash(token)))
}

export async function sessionUser(
  db: Executor,
  token: string,
  now: number,
): Promise<SessionUser | undefined> {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      locale: users.locale,
      managedPointId: users.managedPointId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, now)))
  return user
}
