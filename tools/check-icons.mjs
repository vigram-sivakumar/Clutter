// Measures every registry icon as drawn (headless Chromium, 8x) and fails on the geometric rules in
// docs/foundation/icon-guidelines.md. The source rules (no stroke width, canvas, colour, registry) are in
// packages/desktop-runtime/test/icon-svg.test.mjs; this script covers what only rendering can show.
//
//   npm run check:icons            fail on any violation
//   npm run check:icons -- --all   also list the exempt icons, to review the exemption lists
//
// Not part of `npm test`: it needs a Chromium install.
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const showAll = process.argv.includes('--all');

// Resolution of the measurement. A gap is read to 1/8 px, so a 1px rule passes at 0.95.
const SCALE = 8;
const CELL = 28;
const COLUMNS = 12;
const WRAPPER = 20;
const MIN_GAP = 0.95;
/** A counter (enclosed space) smaller than this is where two strokes cross, not a shape to read. */
const MIN_COUNTER_AREA = 2;
const MAX_INK = 15.5;
const CENTRE_TOLERANCE = 0.6;
const RADIUS_SCALE = [1, 1.5, 2, 2.5, 3];
const RADIUS_TOLERANCE = 0.3;

// Exemptions. Each is a reviewed decision, not a way past the rule: add one only with the reason.
const EXEMPT = {
  // Text or a glyph is drawn inside the icon, so its counters and letter gaps are typographic.
  gap: new Set(['keyEsc', 'calendarToday']),
  // Fills the whole canvas by design (a checkbox is its own frame), or is a brand mark, or an illustration.
  ink: new Set(['checkboxChecked', 'checkboxIndeterminate', 'checkboxUnchecked', 'discord', 'swirl']),
  // Shape is directional or glyph-like, so the mass sits to one side on purpose.
  centre: new Set([
    'bracketLeft', 'bracketRight', 'chat', 'comma', 'control', 'eyeClosed', 'moveDown', 'moveUp', 'moveLeft', 'moveRight',
    'positionLeft', 'positionRight', 'positionTop', 'positionCenter', 'caretRightDouble', 'option', 'description',
    'multiLine', 'squiggleLine', 'signature', 'unsplash', 'template', 'flag', 'brush', 'tabs', 'tabsFlat', 'keyEnter',
    'arrowDownRight', 'restore', 'download', 'upload', 'cherry', 'edit', 'shift',
  ]),
  // Round shapes drawn as one large arc, a fruit, or a glyph: the corner-radius scale does not apply.
  radius: new Set([
    'cherry', 'refresh', 'magnifyingGlass', 'arrowDownRight', 'checkboxUnchecked', 'checkboxChecked',
    'checkboxIndeterminate', 'hide', 'tag', 'chat', 'smile', 'butterfly', 'brush', 'heart', 'favouriteOutline',
    'swirl', 'discord', 'unsplash', 'eye', 'eyeOutline', 'eyeClosed', 'eyeSlash', 'settings', 'pin', 'link',
    'teaCup', 'car', 'flag', 'lock', 'shuffle', 'move', 'moveHand', 'folderOpen', 'folder', 'pdf', 'trash',
  ]),
};
const SMALL = /^caret(Up|Down|Left|Right)$|Sm$/; // drawn at 12px

const scratch = mkdtempSync(join(tmpdir(), 'check-icons-'));
const finish = (code) => { rmSync(scratch, { recursive: true, force: true }); process.exit(code); };

// 1. Render every icon through the real components, at the size AppIcon draws it, with the shared stroke.
const entry = `
  import React from 'react';
  import { renderToStaticMarkup } from 'react-dom/server';
  import { iconRegistry } from ${JSON.stringify(join(root, 'packages/ui/src/components/icon/iconRegistry.ts'))};
  import { DEFAULT_ICON_SIZE, DEFAULT_ICON_STROKE_WIDTH, SMALL_ICON_SIZE } from ${JSON.stringify(join(root, 'packages/ui/src/components/icon/iconDefaults.ts'))};
  const small = ${SMALL.toString()};
  export const markup = Object.fromEntries(Object.entries(iconRegistry).map(([name, Icon]) => {
    const size = small.test(name) ? SMALL_ICON_SIZE : DEFAULT_ICON_SIZE;
    return [name, { size, svg: renderToStaticMarkup(React.createElement(Icon, { width: size, height: size, strokeWidth: DEFAULT_ICON_STROKE_WIDTH })) }];
  }));`;
const bundled = await build({
  stdin: { contents: entry, resolveDir: root, loader: 'jsx' },
  bundle: true, platform: 'node', format: 'esm', write: false, loader: { '.jsx': 'jsx', '.ts': 'ts' }, logLevel: 'error',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
const bundlePath = join(scratch, 'markup.mjs');
writeFileSync(bundlePath, bundled.outputFiles[0].text);
const { markup } = await import(pathToFileURL(bundlePath).href);
const names = Object.keys(markup);

// 2. Corner radii, read from the path data: a quarter-turn curve whose end points differ by r on both axes.
function cornerRadii(svg) {
  const radii = [];
  for (const [, d] of svg.matchAll(/<path[^>]* d="([^"]+)"/g)) {
    const tokens = d.match(/[MLHVCQZ]|-?\d*\.?\d+/g) ?? [];
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0;
    const next = () => Number(tokens[i++]);
    while (i < tokens.length) {
      if (/[A-Za-z]/.test(tokens[i])) { cmd = tokens[i++]; if (cmd === 'Z') { x = sx; y = sy; } continue; }
      if (cmd === 'M') { x = next(); y = next(); sx = x; sy = y; cmd = 'L'; }
      else if (cmd === 'L') { x = next(); y = next(); }
      else if (cmd === 'H') x = next();
      else if (cmd === 'V') y = next();
      else if (cmd === 'C' || cmd === 'Q') {
        const n = cmd === 'C' ? 6 : 4;
        const v = Array.from({ length: n }, next);
        const ex = v[n - 2], ey = v[n - 1];
        const axisAligned = cmd === 'C' && ((Math.abs(v[0] - x) < 1e-3 && Math.abs(v[3] - ey) < 1e-3) || (Math.abs(v[1] - y) < 1e-3 && Math.abs(v[2] - ex) < 1e-3));
        if (axisAligned && Math.abs(Math.abs(ex - x) - Math.abs(ey - y)) < 0.02 && Math.abs(ex - x) > 0.3) radii.push(Math.abs(ex - x));
        x = ex; y = ey;
      } else i++;
    }
  }
  for (const [, rx] of svg.matchAll(/<rect[^>]*\brx="([\d.]+)"/g)) radii.push(Number(rx));
  return radii;
}

// 3. Draw them in a 20px wrapper each, screenshot at 8x and read the pixels.
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ deviceScaleFactor: SCALE, viewport: { width: CELL * COLUMNS, height: CELL * Math.ceil(names.length / COLUMNS) } })).newPage();
  await page.setContent(`<body style="margin:0;background:#fff;color:#000"><style>
    .app-icon{width:${WRAPPER}px;aspect-ratio:1;display:inline-flex;justify-content:center;align-items:center;overflow:visible}
    .app-icon svg *{vector-effect:non-scaling-stroke}
    .cell{position:absolute;width:${CELL}px;height:${CELL}px;display:flex;align-items:center;justify-content:center}
  </style>${names.map((name, i) => `<div class="cell" style="left:${(i % COLUMNS) * CELL}px;top:${Math.floor(i / COLUMNS) * CELL}px"><span class="app-icon">${markup[name].svg}</span></div>`).join('')}</body>`);
  const png = await page.screenshot({ fullPage: true });
  const measured = await page.evaluate(async ({ b64, count, CELL, COLUMNS, SCALE, WRAPPER }) => {
    const image = new Image(); image.src = `data:image/png;base64,${b64}`; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(image, 0, 0);
    const side = CELL * SCALE, origin = (CELL - WRAPPER) / 2, near = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const results = [];
    for (let n = 0; n < count; n++) {
      const data = context.getImageData((n % COLUMNS) * side, Math.floor(n / COLUMNS) * side, side, side).data;
      const ink = new Uint8Array(side * side);
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        if (data[(y * side + x) * 4 + 2] < 128) { ink[y * side + x] = 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      if (x1 < 0) { results.push({ empty: true }); continue; }
      // Connected shapes of ink, and the clear distance between each pair of them.
      const label = new Int32Array(side * side); const shapes = [];
      for (let s = 0; s < side * side; s++) if (ink[s] && !label[s]) {
        const stack = [s], pixels = []; label[s] = shapes.length + 1;
        while (stack.length) {
          const p = stack.pop(); pixels.push(p);
          for (const [dx, dy] of near) {
            const xx = (p % side) + dx, yy = ((p / side) | 0) + dy;
            if (xx < 0 || yy < 0 || xx >= side || yy >= side) continue;
            const q = yy * side + xx; if (ink[q] && !label[q]) { label[q] = shapes.length + 1; stack.push(q); }
          }
        }
        shapes.push(pixels);
      }
      const edge = shapes.map((pixels) => pixels.filter((p) => near.some(([dx, dy]) => !ink[((((p / side) | 0) + dy) * side) + (p % side) + dx])));
      let gap = null;
      if (shapes.length > 1 && shapes.length <= 12) for (let a = 0; a < shapes.length; a++) for (let b = a + 1; b < shapes.length; b++) {
        let best = Infinity; const A = edge[a], B = edge[b], sa = Math.max(1, A.length / 400 | 0), sb = Math.max(1, B.length / 400 | 0);
        for (let i = 0; i < A.length; i += sa) for (let j = 0; j < B.length; j += sb) {
          const dx = (A[i] % side) - (B[j] % side), dy = ((A[i] / side) | 0) - ((B[j] / side) | 0); best = Math.min(best, dx * dx + dy * dy);
        }
        const clear = Math.sqrt(best) / SCALE; if (gap === null || clear < gap) gap = clear;
      }
      // Counters: enclosed background, with the widest circle that fits inside.
      const seen = new Uint8Array(side * side); const counters = [];
      for (let s = 0; s < side * side; s++) if (!ink[s] && !seen[s]) {
        const stack = [s], pixels = []; seen[s] = 1; let open = false;
        while (stack.length) {
          const p = stack.pop(); pixels.push(p);
          const x = p % side, y = (p / side) | 0; if (x === 0 || y === 0 || x === side - 1 || y === side - 1) open = true;
          for (const [dx, dy] of near) {
            const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= side || yy >= side) continue;
            const q = yy * side + xx; if (!ink[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
          }
        }
        if (open || pixels.length < 5) continue;
        const inside = new Set(pixels), rim = pixels.filter((p) => near.some(([dx, dy]) => !inside.has(p + dy * side + dx)));
        let widest = 0; const sp = Math.max(1, pixels.length / 800 | 0), sr = Math.max(1, rim.length / 300 | 0);
        for (let i = 0; i < pixels.length; i += sp) {
          let m = Infinity; for (let j = 0; j < rim.length; j += sr) { const dx = (pixels[i] % side) - (rim[j] % side), dy = ((pixels[i] / side) | 0) - ((rim[j] / side) | 0); m = Math.min(m, dx * dx + dy * dy); }
          widest = Math.max(widest, m);
        }
        counters.push({ area: pixels.length / (SCALE * SCALE), width: 2 * Math.sqrt(widest) / SCALE });
      }
      const left = x0 / SCALE - origin, top = y0 / SCALE - origin, right = (x1 + 1) / SCALE - origin, bottom = (y1 + 1) / SCALE - origin;
      results.push({ left, top, right, bottom, gap, counters });
    }
    return results;
  }, { b64: png.toString('base64'), count: names.length, CELL, COLUMNS, SCALE, WRAPPER });

  // 4. Apply the rules.
  const failures = []; const exempted = [];
  const report = (rule, name, text) => (EXEMPT[rule]?.has(name) ? exempted.push(`${rule}: ${name} ${text}`) : failures.push(`${rule}: ${name} ${text}`));
  names.forEach((name, i) => {
    const m = measured[i];
    if (m.empty) { failures.push(`empty: ${name} draws nothing`); return; }
    const width = m.right - m.left, height = m.bottom - m.top;
    if (m.gap !== null && m.gap < MIN_GAP) report('gap', name, `clear gap ${m.gap.toFixed(2)}px (min ${MIN_GAP})`);
    for (const c of m.counters) if (c.area >= MIN_COUNTER_AREA && c.width < MIN_GAP) report('gap', name, `counter ${c.width.toFixed(2)}px wide`);
    if (!SMALL.test(name) && Math.max(width, height) > MAX_INK) report('ink', name, `ink ${width.toFixed(2)}x${height.toFixed(2)} passes ${MAX_INK}`);
    const off = Math.hypot((m.left + m.right) / 2 - WRAPPER / 2, (m.top + m.bottom) / 2 - WRAPPER / 2);
    if (off > CENTRE_TOLERANCE) report('centre', name, `ink box ${off.toFixed(2)}px off centre`);
    // Under 1px is a detail (a dot, a nib), not a corner.
    for (const r of new Set(cornerRadii(markup[name].svg).filter((v) => v >= 1))) {
      if (!RADIUS_SCALE.some((s) => Math.abs(s - r) <= RADIUS_TOLERANCE)) report('radius', name, `corner radius ${r} is off the scale ${RADIUS_SCALE.join(', ')}`);
    }
  });
  console.log(`Measured ${names.length} icons.`);
  if (showAll && exempted.length) console.log(`Exempt (${exempted.length}):\n  ${exempted.join('\n  ')}`);
  if (failures.length) { console.error(`\n${failures.length} violation(s):\n  ${failures.join('\n  ')}`); finish(1); }
  console.log('Icon geometry rules pass.');
} finally { await browser.close(); }
finish(0);
