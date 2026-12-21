import { describe, expect, it } from 'vitest'
import { checkOpenApi } from './openapi.ts'

describe('OpenAPI check', () => {
  it('accepts the generated text with any line endings', () => {
    expect(checkOpenApi('{\n}\n', '{\n}\n')).toEqual([])
    expect(checkOpenApi('{\r\n}\r\n', '{\n}\n')).toEqual([])
  })

  it('fails when the file is missing or stale', () => {
    expect(checkOpenApi(undefined, '{}\n')).toHaveLength(1)
    expect(checkOpenApi('{ }\n', '{}\n')).toHaveLength(1)
  })
})
