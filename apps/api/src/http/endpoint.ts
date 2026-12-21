import {
  applyDecorators,
  createParamDecorator,
  HttpCode,
  RequestMapping,
  RequestMethod,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common'
import type { Route, RouteInput } from '@shifts/contracts'
import type { Request } from 'express'

export const routeKey = 'shifts:route'

const methods = {
  get: RequestMethod.GET,
  post: RequestMethod.POST,
  put: RequestMethod.PUT,
  delete: RequestMethod.DELETE,
}

/** Binds a handler to a route of `contracts`: address, method and, by metadata, its schemas. */
export const Endpoint = (route: Route): MethodDecorator =>
  applyDecorators(
    RequestMapping({
      method: methods[route.method],
      path: route.path.replaceAll(/\{(\w+)\}/g, ':$1'),
    }),
    HttpCode(200),
    SetMetadata(routeKey, route),
  )

export type ContractRequest = Request & {
  input?: RouteInput<Route>
  idempotencyKey?: string | undefined
}

/** The parameters, query and body after the route's schemas have accepted them. */
export const Input = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ContractRequest>().input,
)

export const IdempotencyKey = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ContractRequest>().idempotencyKey,
)
