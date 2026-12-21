import { createParamDecorator, type CanActivate, type ExecutionContext } from '@nestjs/common'
import { routeOf } from '../http/contract-interceptor.js'
import type { ContractRequest } from '../http/endpoint.js'
import { ProblemError } from '../http/problem.js'
import { nowOf, type Deps } from '../shared/deps.js'
import { sessionUser, tokenOf, type SessionUser } from './session.js'

type AuthRequest = ContractRequest & { user?: SessionUser }

/** Access comes from the route in `contracts` and is checked before anything is read or done. */
export class AuthGuard implements CanActivate {
  constructor(private readonly deps: Deps) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { access } = routeOf(context)
    if (access === 'public') return true
    const request = context.switchToHttp().getRequest<AuthRequest>()
    const token = tokenOf(request.headers.cookie)
    const user = token && (await sessionUser(this.deps.db, token, nowOf(this.deps)))
    if (!user) throw new ProblemError('unauthenticated')
    if (access !== 'session' && access !== user.role) throw new ProblemError('forbidden')
    request.user = user
    return true
  }
}

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>().user,
)
