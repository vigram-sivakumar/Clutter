import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createRequire } from 'node:module';
import type { Node } from 'typescript';

// Use Node's installed compiler directly; this test-only tool does not need Vite transformation.
const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');

const PLUGIN = '@tauri-apps/plugin-fs';

export function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/.test(name) && !/\.test\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/.test(name) ? [path] : [];
  }).sort();
}

interface ImportEvidence {
  names: string[];
  unsupported: Array<{ line: number; form: string }>;
}

/**
 * The permission parity check can only prove the exact API surface for
 * explicit named value imports. Reject forms that obscure that surface
 * rather than silently treating them as no imports. Type-only references
 * do not issue IPC. This is a source tripwire, not a full IPC/data-flow audit.
 */
export function inspectPluginFsImports(source: string, filename = 'source.ts'): ImportEvidence {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const names: string[] = [];
  const unsupported: ImportEvidence['unsupported'] = [];
  const isPlugin = (node: Node | undefined): boolean =>
    !!node && ts.isStringLiteralLike(node) && node.text === PLUGIN;
  const reject = (node: Node, form: string) => {
    unsupported.push({ line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, form });
  };

  function visit(node: Node): void {
    if (ts.isImportDeclaration(node) && isPlugin(node.moduleSpecifier)) {
      const clause = node.importClause;
      if (!clause?.isTypeOnly) {
        const bindings = clause?.namedBindings;
        if (!clause || clause.name || !bindings || !ts.isNamedImports(bindings) || !bindings.elements.length) {
          reject(node, 'non-named import');
        } else {
          for (const entry of bindings.elements) {
            if (!entry.isTypeOnly) names.push((entry.propertyName ?? entry.name).text);
          }
        }
      }
    } else if (ts.isExportDeclaration(node) && isPlugin(node.moduleSpecifier)) {
      if (!node.isTypeOnly) {
        const clause = node.exportClause;
        if (!clause || !ts.isNamedExports(clause) || !clause.elements.length || clause.elements.some((entry) => !entry.isTypeOnly)) {
          reject(node, 'value re-export');
        }
      }
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && isPlugin(node.moduleReference.expression)) {
      if (!node.isTypeOnly) reject(node, 'import equals');
    } else if (ts.isCallExpression(node) && isPlugin(node.arguments[0])) {
      const target = node.expression;
      if (target.kind === ts.SyntaxKind.ImportKeyword) {
        reject(node, 'dynamic import');
      } else if ((ts.isIdentifier(target) && target.text === 'require') ||
        (ts.isPropertyAccessExpression(target) && target.name.text === 'require')) {
        reject(node, 'require');
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(file);
  return { names, unsupported };
}

export function auditPluginFsSource(directory: string) {
  const imports: Array<{ path: string; name: string }> = [];
  const unsupported: Array<{ path: string; line: number; form: string }> = [];
  for (const filename of sourceFiles(directory)) {
    const path = relative(directory, filename).split('\\').join('/');
    const evidence = inspectPluginFsImports(readFileSync(filename, 'utf8'), filename);
    for (const name of evidence.names) imports.push({ path, name });
    for (const entry of evidence.unsupported) unsupported.push({ path, ...entry });
  }
  return { imports, unsupported };
}
