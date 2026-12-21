import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

export function listRepoFiles(root: string): string[] {
  const output = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  return output.split('\0').filter((file) => file !== '' && existsSync(`${root}/${file}`))
}

export function readRepoFile(root: string, file: string): string {
  return readFileSync(`${root}/${file}`, 'utf8')
}
