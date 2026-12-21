import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import ts from 'typescript'

const testFile = /(\.(test|spec)\.tsx?|^e2e\/.+\.tsx?)$/
const journal = 'docs/test-changes.md'

const normalize = (node: ts.Node): string =>
  node
    .getText()
    .replace(/\s+/g, '')
    .replace(/,(?=[\]})])/g, '')

function outermostChain(node: ts.Node): ts.Node {
  const parent = node.parent
  const continues =
    ts.isPropertyAccessExpression(parent) ||
    ts.isAwaitExpression(parent) ||
    (ts.isCallExpression(parent) && parent.expression === node)
  return continues ? outermostChain(parent) : node
}

export function expectationsOf(source: string): string[] {
  const file = ts.createSourceFile('test.tsx', source, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText()
      if (/^(expect|assert)($|\.)/.test(callee)) found.push(normalize(outermostChain(node)))
      const [table] = node.arguments
      if (callee.endsWith('.each') && table && ts.isArrayLiteralExpression(table)) {
        found.push(...table.elements.map(normalize))
      }
    }
    if (ts.isVariableDeclaration(node) && /^expected/i.test(node.name.getText())) {
      found.push(normalize(node))
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}

export function hasChangedExpectations(before: string, after: string): boolean {
  const remaining = expectationsOf(after)
  return expectationsOf(before).some((expectation) => {
    const index = remaining.indexOf(expectation)
    if (index >= 0) remaining.splice(index, 1)
    return index < 0
  })
}

/**
 * The repository is named explicitly: `git rebase --exec` and hooks export `GIT_DIR`, which would
 * otherwise win over the directory given here.
 */
const git = (root: string, args: string[]): string =>
  execFileSync('git', ['--git-dir=.git', '--work-tree=.', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })

function checkDiff(root: string, base: string, target?: string): string[] {
  const range = target ? [base, target] : [base]
  const fields = git(root, ['diff', '--name-status', '-M', '-z', ...range]).split('\0')
  const changed: string[] = []
  let journalUpdated = false
  for (let index = 0; fields[index]; ) {
    const status = fields[index++] ?? ''
    const oldPath = fields[index++] ?? ''
    const newPath = /^[RC]/.test(status) ? (fields[index++] ?? '') : oldPath
    if (newPath === journal && status !== 'D') journalUpdated = true
    if (status === 'A' || !testFile.test(oldPath)) continue
    let after = ''
    if (status !== 'D') {
      after = target
        ? git(root, ['show', `${target}:${newPath}`])
        : existsSync(`${root}/${newPath}`)
          ? readFileSync(`${root}/${newPath}`, 'utf8')
          : ''
    }
    if (hasChangedExpectations(git(root, ['show', `${base}:${oldPath}`]), after)) {
      changed.push(oldPath)
    }
  }
  if (journalUpdated) return []
  return changed.map((file) => `${file}: expectations changed without an entry in ${journal}`)
}

/** Checks both the uncommitted changes and the last commit, so history replay is covered. */
export function checkTestChanges(root: string): string[] {
  const commits = git(root, ['rev-list', '--max-count=2', 'HEAD']).trim().split('\n')
  return [
    ...checkDiff(root, 'HEAD'),
    ...(commits.length > 1 ? checkDiff(root, 'HEAD~1', 'HEAD') : []),
  ]
}
