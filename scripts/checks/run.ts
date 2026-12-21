import { checkCommit, readHeadCommit } from './commits.ts'
import { checkDecisionRecord } from './adr.ts'
import { checkBannedText } from './banned-text.ts'
import { checkColumnTypes, checkMigrationsCurrent, checkMigrationsUntouched } from './database.ts'
import { checkFileNames, checkStructure, checkSuppressions } from './files.ts'
import { checkOpenApi, generateOpenApi } from './openapi.ts'
import { listRepoFiles, readRepoFile } from './repo.ts'
import { checkTestChanges } from './test-changes.ts'
import {
  checkLockedPackages,
  checkLockfiles,
  checkManifest,
  checkRootManifest,
  type Manifest,
} from './versions.ts'
import { checkEffects, checkJsxText, checkMessages } from './web.ts'

const root = process.cwd()
const files = listRepoFiles(root)
const readManifest = (file: string): Manifest => JSON.parse(readRepoFile(root, file)) as Manifest

const committedOpenApi = files.includes('openapi.json')
  ? readRepoFile(root, 'openapi.json')
  : undefined

const errors = [
  ...checkOpenApi(committedOpenApi, await generateOpenApi(root)),
  ...checkFileNames(files),
  ...checkStructure(files),
  ...files.flatMap((file) => checkSuppressions(file, readRepoFile(root, file))),
  ...files.flatMap((file) => checkBannedText(file, readRepoFile(root, file))),
  ...checkTestChanges(root),
  ...files.flatMap((file) => checkColumnTypes(file, readRepoFile(root, file))),
  ...checkMigrationsUntouched(root),
  ...checkMigrationsCurrent(root),
  ...files.flatMap((file) => checkDecisionRecord(file, readRepoFile(root, file))),
  ...checkCommit(readHeadCommit(root)),
  ...files.flatMap((file) => checkJsxText(file, readRepoFile(root, file))),
  ...files.flatMap((file) => checkEffects(file, readRepoFile(root, file))),
  ...checkMessages(
    readRepoFile(root, 'apps/web/messages/uk.json'),
    readRepoFile(root, 'apps/web/messages/pl.json'),
  ),
  ...checkRootManifest(readManifest('package.json')),
  ...checkLockfiles(files),
  ...checkLockedPackages(readRepoFile(root, 'pnpm-lock.yaml')),
  ...files
    .filter((file) => /(^|\/)package\.json$/.test(file))
    .flatMap((file) => checkManifest(file, readManifest(file))),
]

if (errors.length > 0) {
  console.error(errors.join('\n'))
  process.exitCode = 1
}
