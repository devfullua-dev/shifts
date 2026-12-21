import { writeFileSync } from 'node:fs'
import { generateOpenApi } from './checks/openapi.ts'

writeFileSync('openapi.json', await generateOpenApi(process.cwd()))
