import { Controller, Inject, Req, Res } from '@nestjs/common'
import { apiRoutes, sessionCookie, type Me, type RouteInput } from '@shifts/contracts'
import { employeePoints, points, users, type Executor } from '@shifts/db'
import { asc, eq, inArray } from 'drizzle-orm'
import type { Request, Response } from 'express'
import { Endpoint, Input } from '../http/endpoint.js'
import { ProblemError } from '../http/problem.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { CurrentUser } from './auth-guard.js'
import { closeSession, openSession, sessionMs, tokenOf, type SessionUser } from './session.js'

const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' } as const

async function pointsOf(db: Executor, user: SessionUser) {
  const columns = { id: points.id, code: points.code, name: points.name, timeZone: points.timeZone }
  const all = db.select(columns).from(points).orderBy(asc(points.code))
  if (user.role === 'accountant') return all
  if (user.role === 'manager') {
    return all.where(eq(points.id, user.managedPointId!))
  }
  const mine = db
    .select({ id: employeePoints.pointId })
    .from(employeePoints)
    .where(eq(employeePoints.employeeId, user.id))
  return all.where(inArray(points.id, mine))
}

async function describeUser(db: Executor, user: SessionUser): Promise<Me> {
  const { id, name, role, locale } = user
  return { id, name, role, locale, points: await pointsOf(db, user) }
}

@Controller()
export class AuthController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.listUsers)
  async listUsers() {
    const rows = await this.deps.db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .orderBy(asc(users.name))
    return { users: rows }
  }

  @Endpoint(apiRoutes.signIn)
  async signIn(
    @Input() { body }: RouteInput<typeof apiRoutes.signIn>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { db } = this.deps
    const [user] = await db.select().from(users).where(eq(users.id, body.userId))
    if (!user) throw new ProblemError('not_found')
    const token = await openSession(db, user.id, nowOf(this.deps))
    response.cookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionMs })
    return describeUser(db, user)
  }

  @Endpoint(apiRoutes.me)
  me(@CurrentUser() user: SessionUser) {
    return describeUser(this.deps.db, user)
  }

  @Endpoint(apiRoutes.signOut)
  async signOut(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = tokenOf(request.headers.cookie)
    if (token) await closeSession(this.deps.db, token)
    response.clearCookie(sessionCookie, cookieOptions)
    return {}
  }

  @Endpoint(apiRoutes.setLocale)
  async setLocale(
    @Input() { body }: RouteInput<typeof apiRoutes.setLocale>,
    @CurrentUser() user: SessionUser,
  ) {
    await this.deps.db.update(users).set({ locale: body.locale }).where(eq(users.id, user.id))
    return describeUser(this.deps.db, { ...user, locale: body.locale })
  }
}
