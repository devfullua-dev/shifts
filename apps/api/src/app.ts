import 'reflect-metadata'
import { Controller, Module, type INestApplication, type ModuleMetadata } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { apiRoutes } from '@shifts/contracts'
import type { Cache } from '@shifts/db'
import { AuthController } from './auth/auth-controller.js'
import { AuthGuard } from './auth/auth-guard.js'
import { ManagerController } from './manager/manager-controller.js'
import { ScheduleController } from './schedule/schedule-controller.js'
import { SwapsController } from './swaps/swaps-controller.js'
import { NotificationsController } from './notifications/notifications-controller.js'
import { TimeOffController } from './time-off/time-off-controller.js'
import { AttendanceController } from './attendance/attendance-controller.js'
import { PayrollController } from './payroll/payroll-controller.js'
import { depsToken, type Deps } from './shared/deps.js'
import { cacheRulesIn } from './shared/load.js'
import { ContractInterceptor } from './http/contract-interceptor.js'
import { Endpoint } from './http/endpoint.js'
import { ProblemFilter, sendProblem } from './http/problem-filter.js'
import { requestLog } from './http/request-log.js'
import type { ErrorRequestHandler } from 'express'

@Controller()
class HealthController {
  @Endpoint(apiRoutes.health)
  health() {
    return { status: 'ok' }
  }
}

export interface AppParts extends Deps {
  controllers?: NonNullable<ModuleMetadata['controllers']>
  providers?: NonNullable<ModuleMetadata['providers']>
  /** Keeps the rules between requests; without it they are read from the database every time. */
  cache?: Cache
}

export async function createApp(parts: AppParts): Promise<INestApplication> {
  const { logger } = parts
  cacheRulesIn(parts.cache)
  class AppModule {}
  Module({
    controllers: [
      HealthController,
      AuthController,
      ScheduleController,
      ManagerController,
      SwapsController,
      TimeOffController,
      NotificationsController,
      AttendanceController,
      PayrollController,
      ...(parts.controllers ?? []),
    ],
    providers: [{ provide: depsToken, useValue: parts }, ...(parts.providers ?? [])],
  })(AppModule)
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
    abortOnError: false,
  })
  app.use(requestLog(logger))
  app.useBodyParser('json', { limit: '64kb' })
  const parserErrors: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (response.headersSent) next(error)
    else sendProblem(response, error, logger)
  }
  app.use(parserErrors)
  app.useGlobalGuards(new AuthGuard(parts))
  app.useGlobalInterceptors(new ContractInterceptor(logger))
  app.useGlobalFilters(new ProblemFilter(logger))
  return app
}
