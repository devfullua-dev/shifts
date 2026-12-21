import js from '@eslint/js'
import { createNodeResolver, importX } from 'eslint-plugin-import-x'
import tseslint from 'typescript-eslint'
import { clockFiles, configFiles, defaultExportFiles, timeZoneFiles } from './scripts/checks/exceptions.ts'

const clockSyntax = [
  { selector: "NewExpression[callee.name='Date']", message: 'Use the clock module.' },
  { selector: "CallExpression[callee.name='Date']", message: 'Use the clock module.' },
  {
    selector: "NewExpression[callee.name='TZDate'][arguments.length=0]",
    message: 'Use the clock module.',
  },
  { selector: "CallExpression[callee.object.name='TZDate'][callee.property.name='tz']" +
      '[arguments.length=1]', message: 'Use the clock module.' },
]

const skippedTests = '/^(skip|skipIf|runIf|only|todo|fixme)$/'
const testRoot = 'Identifier[name=/^(it|test|describe|suite)$/]'
const testSyntax = [
  {
    selector: `MemberExpression[property.name=${skippedTests}]:has(${testRoot})`,
    message: 'Skipped or focused tests are forbidden.',
  },
]

/** The assignment: the e2e scenario finds elements only by role and accessible name. */
const otherLocators = '/^(locator|frameLocator|getByText|getByTestId|getByLabel|getByPlaceholder|getByTitle|getByAltText|waitForSelector|evaluate|\\$|\\$\\$)$/'
const locatorSyntax = [
  {
    selector: `CallExpression[callee.property.name=${otherLocators}]`,
    message: 'Find elements by role and accessible name only.',
  },
]

const clockProperty = { object: 'Date', property: 'now', message: 'Use the clock module.' }
const envProperty = { object: 'process', property: 'env', message: 'Use the config module.' }

const restrictImports = (regex, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ regex, message }] }],
})

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/coverage/**', '**/reports/**', '.stryker-tmp/**', '.claude/**'] },
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: [
          'vitest.config.ts',
          'vitest.mutation.config.ts',
          'vitest.timing.config.ts',
          'eslint.config.js',
        ] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  { files: ['**/*.js'], extends: [tseslint.configs.disableTypeChecked] },
  {
    plugins: { 'import-x': importX },
    settings: {
      'import-x/resolver-next': [
        createNodeResolver({ extensionAlias: { '.js': ['.ts', '.tsx', '.js'] } }),
      ],
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'import-x/no-relative-packages': 'error',
      'import-x/no-default-export': 'error',
      'no-restricted-syntax': ['error', ...clockSyntax, ...testSyntax],
      'no-restricted-properties': ['error', clockProperty, envProperty],
    },
  },
  {
    files: clockFiles,
    rules: {
      'no-restricted-syntax': ['error', ...testSyntax],
      'no-restricted-properties': ['error', envProperty],
    },
  },
  { files: configFiles, rules: { 'no-restricted-properties': ['error', clockProperty] } },
  {
    files: ['e2e/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...clockSyntax, ...testSyntax, ...locatorSyntax] },
  },
  {
    files: defaultExportFiles,
    rules: { 'import-x/no-default-export': 'off' },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    ignores: timeZoneFiles,
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { paths: [{ name: '@date-fns/tz', message: 'Only the domain time module converts zones.' }] },
      ],
    },
  },
  {
    files: ['apps/web/**'],
    rules: restrictImports('^@shifts/(db|domain|api|worker)(/|$)', 'web may use only contracts.'),
  },
  {
    files: ['apps/api/**'],
    rules: restrictImports('^@shifts/(worker|web)(/|$)', 'api must not import other apps.'),
  },
  {
    files: ['apps/worker/**'],
    rules: restrictImports('^@shifts/(api|web)(/|$)', 'worker must not import other apps.'),
  },
  {
    files: ['packages/contracts/src/**'],
    ignores: ['**/*.test.ts'],
    rules: restrictImports('^(?!\\.|zod(/|$))', 'contracts may import only zod.'),
  },
  {
    files: ['packages/domain/src/**'],
    ignores: ['**/*.test.ts'],
    rules: {
      ...restrictImports(
        '^(?!\\.|@shifts/contracts(/|$)|date-fns(/|$)|@date-fns/tz$)',
        'domain may import only contracts and date libraries.',
      ),
      'no-restricted-syntax': [
        'error',
        ...clockSyntax,
        { selector: 'ImportExpression', message: 'domain must not import dynamically.' },
      ],
    },
  },
)
