// Contract for icon artwork (docs/architecture.md, "Shared component contracts" rule 5):
// AppIcon owns the stroke width, so an icon file never sets one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const icons = new URL('../../ui/src/components/icon/', import.meta.url).pathname;
const directory = join(icons, 'svg');
const files = readdirSync(directory).filter((name) => name.endsWith('.jsx')).sort();
const source = (name) => readFileSync(join(directory, name), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const registry = readFileSync(join(icons, 'iconRegistry.ts'), 'utf8');

// Existing exceptions. Do not add to these lists without an explicit user decision.
const CANVAS = { default: '0 0 16 16' };
const OTHER_CANVAS = new Map([['swirl.jsx', '0 0 27 31'], ['discord.jsx', '0 0 126.644 96']]);
// The small (12px) set: carets, and every `<name>-sm.jsx`, which AppIcon draws at size 12 in place of `<name>`.
const SMALL_CANVAS = '0 0 12 12';
const isSmall = (name) => /^caret-(up|down|left|right)\.jsx$/.test(name) || name.endsWith('-sm.jsx');
const OWN_COLOUR = new Set([
  'unsplash.jsx', 'calendar-dot.jsx', 'circle-dot.jsx', 'checkbox-checked.jsx',
  'checkbox-indeterminate.jsx', 'favourite-filled.jsx',
]);

test('icon artwork never sets a stroke width, so AppIcon owns it', () => {
  for (const name of files) {
    const text = source(name);
    assert.ok(!/strokeWidth|stroke-width/.test(text),
      `${name} hardcodes a stroke width; draw thick shapes as filled rect or circle and let AppIcon set the line`);
    assert.ok(!/vector-effect|vectorEffect|style=/.test(text), `${name} styles itself; AppIcon owns stroke scaling`);
  }
});

test('icon artwork receives AppIcon props on the root svg', () => {
  for (const name of files) {
    assert.match(source(name), /<svg\b[^>]*\{\.\.\.(props|svgProps)\}/, `${name} must spread props on its root <svg>`);
  }
});

test('icon artwork uses the shared canvas and currentColor', () => {
  for (const name of files) {
    const text = source(name);
    const viewBox = text.match(/viewBox="([^"]+)"/)?.[1];
    assert.equal(viewBox, isSmall(name) ? SMALL_CANVAS : OTHER_CANVAS.get(name) ?? CANVAS.default, `${name} canvas`);
    if (OWN_COLOUR.has(name)) continue;
    assert.ok(!/(fill|stroke)="(#|rgb|hsl|var\()/i.test(text), `${name} hardcodes a colour; use currentColor`);
  }
});

test('every icon file is registered once', () => {
  for (const name of files) {
    assert.equal(registry.split(`./svg/${name}'`).length - 1, 1, `${name} must be imported by iconRegistry.ts exactly once`);
  }
  for (const [, file] of registry.matchAll(/from '\.\/svg\/([^']+)'/g)) assert.ok(files.includes(file), `${file} is missing`);
});

test('the shared stroke default and its token agree', () => {
  const width = readFileSync(join(icons, 'iconDefaults.ts'), 'utf8').match(/DEFAULT_ICON_STROKE_WIDTH\s*=\s*([\d.]+)/)?.[1];
  const token = readFileSync(new URL('../../ui/src/design-system/tokens.css', import.meta.url), 'utf8')
    .match(/--icon-stroke:\s*([\d.]+)px/)?.[1];
  assert.equal(width, token);
});

test('a small (-sm) asset belongs to a 16px icon of the same name', () => {
  for (const name of files.filter((file) => file.endsWith('-sm.jsx'))) {
    assert.ok(files.includes(name.replace('-sm.jsx', '.jsx')), `${name} has no base icon to stand in for`);
  }
});

// An icon drawn at 12px is a designed asset, never a 16px one scaled down: it has an `<name>Sm`, or it is a caret.
const SCALED_AT_12 = new Set(['brush']);
test('literal 12px AppIcon callers use a designed small asset', () => {
  const root = new URL('../../ui/src/', import.meta.url).pathname;
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : /\.(jsx|tsx)$/.test(entry.name) ? [join(dir, entry.name)] : []);
  for (const file of walk(root)) {
    for (const [, icon] of readFileSync(file, 'utf8').matchAll(/<AppIcon[^>]*\bicon="(\w+)"[^>]*\bsize=\{12\}/g)) {
      assert.ok(icon.startsWith('caret') || registry.includes(`${icon}Sm:`) || SCALED_AT_12.has(icon),
        `${file.replace(root, '')} draws ${icon} at 12px without a designed ${icon}Sm asset`);
    }
  }
});
