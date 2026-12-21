import 'reflect-metadata'
import { Controller, Module, type INestApplication, type ModuleMetadata } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { apiRoutes } from '@shifts/contracts'
import type { Logger } from 'pino'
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

export interface AppParts {
  logger: Logger
  controllers?: NonNullable<ModuleMetadata['controllers']>
  providers?: NonNullable<ModuleMetadata['providers']>
}

export async function createApp(parts: AppParts): Promise<INestApplication> {
  const { logger } = parts
  class AppModule {}
  Module({
    controllers: [HealthController, ...(parts.controllers ?? [])],
    providers: parts.providers ?? [],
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
  app.useGlobalInterceptors(new ContractInterceptor(logger))
  app.useGlobalFilters(new ProblemFilter(logger))
  return app
}
