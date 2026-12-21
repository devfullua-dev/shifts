import { z } from 'zod'
import { apiRoutes } from './api/routes.js'
import { problemCatalog, problemSchema, problemType, type ProblemCode } from './errors.js'
import { idempotencyKeyHeader, idempotencyKeySchema, sessionCookie, type Route } from './http.js'

const jsonSchema = (schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> => {
  const result: Record<string, unknown> = z.toJSONSchema(schema, { io })
  delete result.$schema
  return result
}

function parameters(route: Route) {
  const from = (schema: z.ZodType | undefined, place: 'path' | 'query') => {
    if (!schema) return []
    const object = jsonSchema(schema, 'input') as {
      properties?: Record<string, unknown>
      required?: string[]
    }
    return Object.entries(object.properties ?? {}).map(([name, value]) => ({
      name,
      in: place,
      required: object.required?.includes(name) ?? false,
      schema: value,
    }))
  }
  const key = {
    name: idempotencyKeyHeader,
    in: 'header',
    required: false,
    schema: jsonSchema(idempotencyKeySchema, 'input'),
  }
  return [
    ...from(route.params, 'path'),
    ...from(route.query, 'query'),
    ...(route.idempotent ? [key] : []),
  ]
}

/** The errors a route can answer with, including those every route shares. */
export function routeProblems(route: Route): ProblemCode[] {
  const shared: ProblemCode[] = ['validation', 'internal']
  if (route.access !== 'public') shared.push('unauthenticated', 'forbidden')
  if (route.body) shared.push('payload_too_large')
  if (route.idempotent) shared.push('idempotency_conflict')
  return [...new Set([...shared, ...(route.problems ?? [])])]
}

function responses(route: Route) {
  const success =
    route.response === 'csv'
      ? { 'text/csv': { schema: { type: 'string' } } }
      : { 'application/json': { schema: jsonSchema(route.response, 'output') } }
  const byStatus = new Map<number, ProblemCode[]>()
  for (const code of routeProblems(route)) {
    const { status } = problemCatalog[code]
    byStatus.set(status, [...(byStatus.get(status) ?? []), code])
  }
  const errors = [...byStatus]
    .sort(([a], [b]) => a - b)
    .map(([status, codes]) => [
      String(status),
      {
        description: codes.map(problemType).join(', '),
        content: {
          'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } },
        },
      },
    ])
  return {
    '200': { description: 'OK', content: success },
    ...(Object.fromEntries(errors) as Record<string, unknown>),
  }
}

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const [name, route] of Object.entries(apiRoutes) as [string, Route][]) {
    paths[route.path] = {
      ...paths[route.path],
      [route.method]: {
        operationId: name,
        ...(route.access === 'public' ? {} : { security: [{ session: [] }] }),
        parameters: parameters(route),
        ...(route.body && {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: jsonSchema(route.body, 'input') } },
          },
        }),
        responses: responses(route),
      },
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Shifts API', version: '1.0.0' },
    paths,
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: sessionCookie } },
      schemas: { Problem: jsonSchema(problemSchema, 'output') },
    },
  }
}

/** The exact text of `openapi.json`. */
export const openApiText = (): string => `${JSON.stringify(openApiDocument(), null, 2)}\n`
