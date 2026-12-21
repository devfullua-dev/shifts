import { pathToFileURL } from 'node:url'

/** Text of the document generated from the built `contracts` package. */
export async function generateOpenApi(root: string): Promise<string> {
  const entry = pathToFileURL(`${root}/packages/contracts/dist/openapi.js`).href
  const module = (await import(entry)) as { openApiText: () => string }
  return module.openApiText()
}

export function checkOpenApi(committed: string | undefined, generated: string): string[] {
  if (committed?.replaceAll('\r\n', '\n') === generated) return []
  return ['openapi.json differs from the schemas: run `pnpm openapi` and commit the result']
}
