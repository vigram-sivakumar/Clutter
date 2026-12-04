import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const settingsChoice = join(root, '../../components/settings-entry/SettingsChoice.tsx');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : path.endsWith('.tsx') && !path.includes('.test.') ? [path] : [];
  });
}

describe('Settings action button props', () => {
  it('uses large text action buttons with semantic variants, preserving icon-only and contribution-card exceptions', () => {
    const seen: string[] = [];
    for (const path of [...files(root), settingsChoice]) {
      const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      function visit(node: ts.Node) {
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(source) === 'Button') {
          const props = node.attributes.properties.filter(ts.isJsxAttribute);
          const attr = (name: string) => props.find(p => p.name.getText(source) === name);
          if (!attr('isIconOnly') && !attr('isLink')) {
            const location = path + ':' + source.getLineAndCharacterOfPosition(node.getStart(source)).line;
            seen.push(location);
            const size = attr('size')?.initializer;
            expect(size && ts.isStringLiteral(size) ? size.text : undefined, location).toBe('large');
            const variant = attr('variant')?.initializer;
            const contribution = path.endsWith('/SupportPage.tsx') && attr('className')?.initializer?.getText(source) === '"support-page__button"';
            if (contribution) {
              expect(variant?.getText(source), location).toBe("{contribution.featured ? 'primary' : 'outline-fill'}");
            } else {
              expect(['outline', 'primary', 'outline-danger'], location).toContain(variant && ts.isStringLiteral(variant) ? variant.text : undefined);
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    expect(seen.length).toBeGreaterThanOrEqual(12);
  });
});
