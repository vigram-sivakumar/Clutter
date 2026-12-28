import ts from 'typescript';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, relative, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoPath = (path) => relative(root, path).split(sep).join('/');
const allowed = {
  core: [],
  editor: ['core'],
  ui: ['core', 'editor'],
  'desktop-runtime': ['core', 'editor'],
};
let count = 0;
// Inline error messages are one shared component (InlineMessage: danger caption + role="alert"). Other owners of
// a literal role="alert": the Toast (app-level feedback) and the full-screen startup failure.
const MAY_DECLARE_ALERT = /^packages\/ui\/src\/components\/(?:inline-message\/|toast\/|startup\/StartupFrame\.jsx$)/;
// Migrations deferred because another uncommitted task is editing these files (see WORK_IN_PROGRESS.md);
// remove each entry when its message moves to InlineMessage. Never add to this list.
const PENDING_INLINE_MESSAGE = new Set([
  'packages/ui/src/app.jsx',
  'packages/ui/src/features/sidebar/WorkspaceSidebar.jsx',
  'packages/ui/src/features/page/PageCoverPicker.jsx',
]);
const walk = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(directory, d.name)) : [join(directory, d.name)]
  );
for (const [owner, targets] of Object.entries(allowed)) {
  for (const file of walk(join(root, 'packages', owner, 'src')).filter((p) =>
    /\.(?:[cm]?[jt]s|[jt]sx)$/.test(p)
  )) {
    const text = readFileSync(file, 'utf8');
    if (owner === 'ui' && /__clutter[A-Z]/.test(text))
      throw Error('Native bridge globals belong in desktop composition; inject a callback or observe layout: ' + file);
    const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const sharedUi = /^packages\/ui\/src\/(?:components|design-system|interaction)\//.test(repoPath(file));
    const check = (spec) => {
      if (/^date-fns(?:\/|$)/.test(spec) && repoPath(file) !== 'packages/ui/src/components/calendar/dates/dateDisplay.mjs')
        throw Error('Date formatting dependency must stay in the shared UI date display owner: ' + file + ' -> ' + spec);
      let target;
      if (spec.startsWith('.'))
        target = repoPath(resolve(dirname(file), spec));
      else if (spec.startsWith('@clutter/'))
        target = 'packages/' + spec.slice('@clutter/'.length);
      else {
        if (repoPath(file) === 'packages/core/src/recurrence.ts' &&
            ['rrule-temporal', 'temporal-polyfill'].includes(spec)) return;
        if (owner === 'core' || (owner === 'ui' && spec.startsWith('node:')))
          throw Error('Invalid platform dependency: ' + file + ' -> ' + spec);
        return;
      }
      if (target.startsWith('docs/') || target.startsWith('apps/'))
        throw Error('Invalid composition dependency: ' + file + ' -> ' + spec);
      if (sharedUi && target.startsWith('packages/ui/src/features/'))
        throw Error('Shared UI imports a feature: ' + file + ' -> ' + spec);
      const packageName = target.split('/')[1];
      if (packageName !== owner && !targets.includes(packageName))
        throw Error('Invalid package dependency: ' + file + ' -> ' + spec);
      if (
        owner === 'ui' &&
        /editor\/(src\/)?(backend|engine|page-codec|page-model|qualified-replica)/.test(
          target
        )
      )
        throw Error('UI imports backend codec');
    };
    const visit = (node) => {
      if (
        owner === 'ui' &&
        ts.isJsxAttribute(node) &&
        node.name.getText() === 'role' &&
        node.initializer &&
        ts.isStringLiteral(node.initializer) &&
        node.initializer.text === 'alert' &&
        !MAY_DECLARE_ALERT.test(repoPath(file)) &&
        !PENDING_INLINE_MESSAGE.has(repoPath(file))
      )
        throw Error('Hand-rolled role="alert": use components/inline-message/InlineMessage: ' + repoPath(file));
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        check(node.moduleSpecifier.text);
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length === 1 &&
        ts.isStringLiteral(node.arguments[0])
      )
        check(node.arguments[0].text);
      ts.forEachChild(node, visit);
    };
    visit(ast);
    count++;
  }
}
// Every shared component folder is rendered by at least one Storybook story, so no shared control ships without
// a place to see, exercise and verify it (see the shared component contracts in docs/architecture.md).
const storiesDirectory = join(root, 'tools/storybook/stories');
const storySources = readdirSync(storiesDirectory)
  .filter((name) => name.endsWith('.stories.jsx'))
  .map((name) => readFileSync(join(storiesDirectory, name), 'utf8'))
  .join('\n');
const componentsDirectory = join(root, 'packages/ui/src/components');
const withoutStory = readdirSync(componentsDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !storySources.includes('/components/' + entry.name + '/'))
  .map((entry) => entry.name);
if (withoutStory.length)
  throw Error('Shared component without a Storybook story: ' + withoutStory.join(', '));
const retiredSources = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((d) => {
    if (
      [
        'node_modules',
        'target',
        'dist',
        'out',
        'artifacts',
        'coverage',
        '.git',
      ].includes(d.name)
    )
      return [];
    const p = join(directory, d.name);
    return d.isDirectory() ? retiredSources(p) : [p];
  });
for (const retired of [
  'apps/app',
  'apps/foundation-desktop',
  'packages/foundation-runtime',
  'packages/foundation-ui',
  'packages/automation',
  'workers',
]) {
  const directory = join(root, retired);
  if (
    existsSync(directory) &&
    retiredSources(directory).some(
      (p) =>
        /\.(ts|tsx|js|jsx|mjs|mts|rs|swift|c|cpp|py)$/.test(p) ||
        /(?:package\.json|Cargo\.toml)$/.test(p)
    )
  )
    throw Error('Retired implementation remains: ' + retired);
}
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'))).packages;
if (
  Object.keys(lock).some((p) =>
    /node_modules\/(?:@codemirror\/|@lezer\/|codemirror(?:\/|$)|markdown-it(?:\/|$)|marked(?:\/|$))/.test(
      p
    )
  )
)
  throw Error('Legacy Markdown/CM6 dependency remains');
console.log(
  'Validated ' +
    count +
    ' shared source files, package directions and retired product/dependency removal.'
);
