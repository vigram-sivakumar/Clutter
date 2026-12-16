import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..');
const site = join(src, '../../../docs/public-site/assets');
const retired = /--foreground-(?:placeholder|inverse|brand|white|black)\b/;

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.(css|ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.[^.]+$/.test(entry.name)) yield path;
  }
}

describe('shared foreground colour contract', () => {
  it('retires obsolete foreground roles in application and public-site sources', () => {
    const remaining = [...sourceFiles(src), ...sourceFiles(site)]
      .filter((path) => retired.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('keeps exactly nine approved solid foreground roles in each theme', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const themes = [...css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)];
      expect(themes.map((match) => match[1]).sort()).toEqual(['dark', 'light']);
      for (const [, theme, body] of themes) {
        const values = Object.fromEntries([...body!.matchAll(/--foreground-([\w-]+):\s*([^;]+);/g)]
          .map(([, role, value]) => [role, value?.trim()]));
        expect(values).toEqual(theme === 'dark'
          ? { primary: 'var(--neutral-75)', secondary: 'var(--neutral-250)', tertiary: 'var(--neutral-400)', 'on-brand': 'var(--neutral-900)', accent: 'var(--brand-400)', code: 'var(--red-450)', danger: 'var(--red-400)', 'on-danger': 'white', 'on-calendar': 'var(--neutral-900)' }
          : { primary: 'var(--neutral-875)', secondary: 'var(--neutral-650)', tertiary: 'var(--neutral-500)', 'on-brand': 'var(--neutral-0)', accent: 'var(--brand-700)', code: 'var(--red-750)', danger: 'var(--red-700)', 'on-danger': 'white', 'on-calendar': 'var(--neutral-0)' });
      }
    }
  });
  it('keeps inverse icon badges and branded foregrounds on their shared semantic colours', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('design-system/styles/utilities.css')).toMatch(/\.icon-badge\s*\{[^}]*background-color:\s*var\(--foreground-primary\);[^}]*color:\s*var\(--surface-primary\);/);
    expect(read('components/button/Button.css')).toMatch(/\.button--primary\s*\{[^}]*background:\s*var\(--surface-brand\);[^}]*color:\s*var\(--foreground-on-brand\);/);
    const collection = read('app/layouts/page/body/CollectionHeaderAction.css');
    expect(collection).not.toMatch(/--surface-brand|--foreground-on-brand/);
    expect(collection).toMatch(/\.collection-header-actions__group\s*\{[^}]*height:\s*var\(--height-xl\);/);
    const group = read('components/button/ButtonGroup.css');
    expect(group).not.toMatch(/--surface-brand|--foreground-on-brand/);
    expect(group).toMatch(/\.button-group--raised\s*\{[^}]*border-radius:\s*var\(--group-radius\);[^}]*padding:\s*var\(--group-padding\);[^}]*background:\s*var\(--surface-raised\);[^}]*box-shadow:\s*var\(--ring-inner\),\s*var\(--ring-outer\),\s*var\(--shadow-sm\)/);
    expect(collection).not.toContain('var(--ring-outer)');
    expect(read('features/markdown/editor/codemirror/media-presentation/MediaFloatingControls.css')).not.toContain('var(--ring-outer)');
    expect(collection).toMatch(/\.collection-header-actions__add-button-divider\s*\{[^}]*background:\s*var\(--border-strong\)/);
    expect(read('components/button/Button.css')).toMatch(/\.button--outline-fill\s*\{[^}]*background:\s*var\(--surface-tertiary\);[^}]*box-shadow:\s*var\(--border-inset-subtle\);/);
    expect(read('components/button/Button.css')).toMatch(/\.button--outline\s*\{[^}]*background:\s*transparent;[^}]*box-shadow:\s*var\(--border-inset-strong\);/);
    expect(read('components/button/Button.css')).not.toContain('var(--ring-outer)');
    expect(read('components/button/Button.css')).toContain(".button.button--outline-fill:not(:disabled):is(:hover, :focus-visible, :where(html[data-overlay-input='keyboard'] .overlay) :focus)");
    expect(read('components/drag-ghost/DragGhost.css')).toMatch(/background:\s*var\(--surface-brand\);\s*color:\s*var\(--foreground-on-brand\);/);
  });
});

describe('shared surface colour contract', () => {
  it('retires root and separate layer roles throughout application and public-site sources', () => {
    const retiredSurface = /--(?:surface-(?:root|layer-(?:subtle|strong))|collection-card-surface)\b/;
    const remaining = [
      ...sourceFiles(src),
      ...sourceFiles(site),
      join(src, '../index.html'),
      join(src, '../snapshot-renderer.html'),
    ].filter((path) => retiredSurface.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('keeps shared surface roles and independent theme values, including app badge fill', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const expected = {
        primary: ['var(--neutral-0)', 'var(--neutral-900)'],
        secondary: ['var(--neutral-50)', 'var(--neutral-875)'],
        tertiary: ['var(--neutral-75)', path === join(src, 'design-system/theme.css') ? 'var(--neutral-800)' : 'var(--neutral-850)'],
        ...(path === join(src, 'design-system/theme.css') ? { 'accent-subtle': ['color-mix(in srgb, var(--surface-brand) 20%, transparent)', 'color-mix(in srgb, var(--surface-brand) 22%, transparent)'] } : {}),
        raised: ['var(--neutral-25)', 'var(--neutral-890)'],
        brand: ['var(--accent)', 'var(--accent)'],
        danger: ['var(--red-500)', 'var(--red-600)'],
        layer: ['rgba(255, 255, 255, 0.035)', 'rgba(40, 40, 40, 0.04)'],
        highlight: ['rgba(255, 210, 0, 0.26)', 'rgba(255, 230, 0, 0.42)'],
        hover: ['rgb(var(--state-base) / var(--state-hover-strength))', 'rgb(var(--state-base) / var(--state-hover-strength))'],
        selected: ['rgb(var(--state-base) / 6%)', 'rgb(var(--state-base) / 6%)'],
        'selected-accent': Array(2).fill(`color-mix( in srgb, var(--surface-brand) ${path === join(src, 'design-system/theme.css') ? 10 : 12}%, transparent )`),
        selection: Array(2).fill(`color-mix( in srgb, var(--surface-brand) ${path === join(src, 'design-system/theme.css') ? 38 : 22}%, transparent )`),
      };
      const declarations = [...css.matchAll(/--surface-([\w-]+):\s*([^;]+);/g)];
      expect([...new Set(declarations.map((match) => match[1]))].sort()).toEqual(Object.keys(expected).sort());
      const normalize = (value: string) => value.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
      for (const [name, values] of Object.entries(expected)) {
        expect(declarations.filter((match) => match[1] === name)
          .map((match) => normalize(match[2]!)).sort()).toEqual(values.map(normalize).sort());
      }
    }
  });

  it('keeps the neutral ramp identical in the app and public site', () => {
    const expected = [
      ['0', '#ffffff'],
      ['25', '#fafafa'],
      ['50', '#f7f7f7'],
      ['75', '#f0f0f0'],
      ['100', '#e9e9e9'],
      ['150', '#dddddd'],
      ['200', '#cfcfcf'],
      ['250', '#c2c2c2'],
      ['300', '#b4b4b4'],
      ['400', '#979797'],
      ['450', '#818181'],
      ['500', '#696969'],
      ['600', '#515151'],
      ['650', '#454545'],
      ['700', '#3a3a3a'],
      ['800', '#272727'],
      ['850', '#222222'],
      ['875', '#1e1e1e'],
      ['890', '#1c1c1c'],
      ['900', '#1a1a1a'],
      ['950', '#141414'],
    ];
    for (const path of [join(src, 'design-system/tokens.css'), join(site, 'tokens.css')]) {
      const css = readFileSync(path, 'utf8');
      expect([...css.matchAll(/--neutral-(\d+):\s*([^;]+);/g)].map(([, step, hex]) => [step, hex])).toEqual(expected);
    }
  });

  it('validates neutral perceptual spacing, foreground hierarchy and solid-surface contrast', () => {
    const linear = (hex: string) => hex.match(/[\da-f]{2}/gi)!.map((part) => {
      const v = parseInt(part, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const lab = (hex: string) => {
      const [r, g, b] = linear(hex);
      const l = Math.cbrt(0.4122214708 * r! + 0.5363325363 * g! + 0.0514459929 * b!);
      const m = Math.cbrt(0.2119034982 * r! + 0.6806995451 * g! + 0.1073969566 * b!);
      const s = Math.cbrt(0.0883024619 * r! + 0.2817188376 * g! + 0.6299787005 * b!);
      return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s] as const;
    };
    const luminance = (hex: string) => {
      const [r, g, b] = linear(hex);
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const [tokensPath, themePath] of [
      [join(src, 'design-system/tokens.css'), join(src, 'design-system/theme.css')],
      [join(site, 'tokens.css'), join(site, 'theme.css')],
    ] as const) {
      const entries = [...readFileSync(tokensPath, 'utf8').matchAll(/--neutral-(\d+):\s*(#[\da-f]{6});/g)].map(([, step, hex]) => [step!, hex!] as const);
      const tokens = Object.fromEntries(entries);
      // The graphite ramp must not reintroduce a warm or cool colour cast.
      for (const [, hex] of entries) expect(hex).toMatch(/^#([\da-f]{2})\1\1$/i);
      const labs = entries.map(([, hex]) => lab(hex));
      for (const [i, v] of labs.entries()) {
        expect(Math.hypot(v[1], v[2])).toBeLessThanOrEqual(0.01);
        if (!i) continue;
        const u = labs[i - 1]!;
        expect(v[0]).toBeLessThan(u[0]);
        expect(Math.hypot(v[0] - u[0], v[1] - u[1], v[2] - u[2])).toBeLessThanOrEqual(0.10);
      }
      for (const [, mode, body] of readFileSync(themePath, 'utf8').matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)) {
        const roles = Object.fromEntries([...body!.matchAll(/--((?:foreground|surface)-(?:primary|secondary|tertiary|raised)):\s*var\(--neutral-(\d+)\);/g)].map(([, role, step]) => [role, step]));
        const hex = (role: string) => tokens[roles[role]!]!;
        const surfaceOrder = ['primary', 'raised', 'secondary', 'tertiary'];
        const surface = surfaceOrder.map(role => hex('surface-' + role));
        const foreground = ['primary', 'secondary', 'tertiary'].map(role => hex('foreground-' + role));
        for (let i = 1; i < surface.length; i++) {
          const delta = lab(surface[i]!)[0] - lab(surface[i - 1]!)[0];
          expect(mode === 'dark' ? delta : -delta).toBeGreaterThan(0);
          // Owner-approved exception: the app's dark secondary (#1e1e1e)
          // to tertiary (#272727) gap is intentionally more pronounced.
          const isDarkAppSecondaryToTertiary =
            themePath === join(src, 'design-system/theme.css') &&
            mode === 'dark' &&
            surfaceOrder[i - 1] === 'secondary' &&
            surfaceOrder[i] === 'tertiary';
          const maximumGap = isDarkAppSecondaryToTertiary ? 0.038 : 0.025;
          expect(Math.abs(delta)).toBeLessThanOrEqual(maximumGap);
        }
        for (let i = 1; i < foreground.length; i++) {
          const delta = lab(foreground[i]!)[0] - lab(foreground[i - 1]!)[0];
          expect(mode === 'dark' ? -delta : delta).toBeGreaterThanOrEqual(0.13);
        }
        for (const fg of foreground) for (const bg of surface) {
          const x = luminance(fg), y = luminance(bg);
          expect((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('matches the startup backgrounds to the secondary surface', () => {
    const html = readFileSync(join(src, '../index.html'), 'utf8');
    const css = readFileSync(join(src, 'design-system/tokens.css'), 'utf8');
    for (const [theme, step] of [['dark', '875'], ['light', '50']]) {
      const hex = css.match(new RegExp('--neutral-' + step + ':\\s*(#[\\da-f]{6});'))?.[1];
      expect(hex).toBeDefined();
      expect(html).toMatch(new RegExp("html\\[data-theme='" + theme + "'\\]\\s*\\{\\s*background:\\s*" + hex + ';'));
    }
  });

  it('keeps permanent filled surfaces separate from table hover and focus feedback', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('components/button/Button.css')).toMatch(/\.button--filled\s*\{[^}]*background:\s*color-mix\(\s*in srgb,\s*var\(--surface-tertiary\) 98%,\s*rgb\(var\(--state-base\)\) 2%\s*\)/);
    expect(read('components/alert/Alert.css')).toContain('background: var(--surface-raised);');
    expect(read('components/shortcut-key/ShortcutKey.css')).toContain('background: var(--surface-layer);');
    expect(read('features/markdown/editor/codemirror/table/integration/tableWidget.css')).toMatch(
      /\.cm-table-quick-add:hover,\s*\.cm-editor \.cm-table-quick-add:focus-visible\s*\{[^}]*background:\s*var\(--surface-hover\)/,
    );
  });
});


describe('shared border colour contract', () => {
  it('retires obsolete border colours and inset recipes throughout app and public-site sources', () => {
    const retiredBorder = /--(?:border-(?:active|focus|light)|shadow-inset-[\w-]+|ring-(?:subtle|strong|raised)(?![\w-])|rim-(?:outer|inner))\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredBorder.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('shares the brand and border accent with approved border colours', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const themes = [...css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)];
      expect(themes.map((match) => match[1]).sort()).toEqual(['dark', 'light']);
      for (const [, theme, body] of themes) {
        const values = Object.fromEntries([...body!.matchAll(/--(accent|border-[\w-]+|surface-brand|foreground-on-brand):\s*([^;]+);/g)]
          .map(([, role, value]) => [role, value?.trim()]));
        expect(values).toEqual({
          'border-subtle': theme === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)',
          'border-strong': theme === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)',
          'border-structural': theme === 'dark' ? 'var(--neutral-700)' : 'var(--neutral-150)',
          'border-inset-subtle': 'inset 0 0 0 1px var(--border-subtle)',
          'border-inset-strong': 'inset 0 0 0 1px var(--border-strong)',
          accent: theme === 'dark' ? 'var(--brand-400)' : 'var(--brand-600)',
          'border-accent': 'var(--accent)',
          'surface-brand': 'var(--accent)',
          'foreground-on-brand': theme === 'dark' ? 'var(--neutral-900)' : 'var(--neutral-0)',
        });
      }
    }
  });

  it('keeps ordinary card rings without the retired Add card variant', () => {
    const cards = readFileSync(join(src, 'features/collection/components/card/CollectionCard.css'), 'utf8');
    expect(cards).not.toContain('.collection-card--empty');
    const entry = readFileSync(join(src, 'features/collection/components/entry/CollectionEntry.css'), 'utf8');
    expect(cards).toMatch(/\.collection-card\s*\{[^}]*--collection-card-edge-inset:\s*1px;[^}]*padding:\s*var\(--collection-card-edge-inset\);/);
    expect(cards).toMatch(/\.collection-card\s*\{[^}]*box-shadow:\s*var\(--ring-outer\),\s*var\(--shadow-sm\);/);
    expect(cards).toMatch(/\.collection-card::after\s*\{[^}]*box-shadow:\s*var\(--ring-inner\)/);
    expect(entry).not.toMatch(/\.collection-entry--folder-card/);
    expect(readFileSync(join(site, 'site.css'), 'utf8')).toMatch(/\.components li\s*\{[^}]*border-top:\s*1px solid var\(--border-subtle\)/);
  });

  it('shares accent colour without changing focus, selection or drop geometry', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const base = read('design-system/styles/base.css');
    expect(base).toMatch(/button:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) button:focus\s*\{[^}]*outline:\s*2px solid var\(--border-accent\);[^}]*outline-offset:\s*2px;/);
    expect(base).toMatch(/button\.clutter-interactive:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) button\.clutter-interactive:focus\s*\{[^}]*outline:\s*2px solid var\(--border-strong\);[^}]*outline-offset:\s*2px;/);
    expect(read('components/entry/Entry.css')).toMatch(/\.entry:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) \.entry:focus,\s*:where\(html\[data-overlay-input='keyboard'\]\) \.entry\[data-entry-row-navigation\]:focus\s*\{[^}]*outline:\s*2px solid var\(--border-accent\);[^}]*outline-offset:\s*2px;/);
    expect(read('components/caret/Caret.css')).toMatch(/\.caret-slot\s*\{[^}]*border-radius:\s*var\(--radius-sm\);/);
    const sidebarView = read('app/layouts/sidebar/view/Sidebar.View.css');
    expect(sidebarView).toMatch(/\.view\s*\{[^}]*gap:\s*var\(--space-12\);/);
    expect(sidebarView).toMatch(/\.view--content\s*\{[^}]*overflow-y:\s*auto;[^}]*padding-top:\s*var\(--space-4\);/);
    expect(read('components/emoji-tray/EmojiTray.css')).toMatch(/\.emoji-tray__item:focus-visible,\s*:where\(html\[data-overlay-input='keyboard'\] \.overlay\) \.emoji-tray__item:focus\s*\{[^}]*outline-offset:\s*-2px;/);
    expect(read('components/drag-ghost/DropFeedback.css')).toMatch(/\.drop-feedback--inside\s*\{[^}]*border:\s*1\.5px solid var\(--border-accent\)/);
    expect(read('components/drag-ghost/DropFeedback.css')).toMatch(/\.drop-feedback--insert\s*\{[^}]*height:\s*2px;[^}]*background:\s*var\(--border-accent\)/);
    for (const path of ['features/collection/selection/marquee.css', 'features/markdown/editor/codemirror/semantic-block-selection/semanticBlockPaint.css']) {
      const css = read(path);
      expect(css).toContain('border: 1px solid color-mix(in srgb, var(--border-accent) 35%, transparent);');
      expect(css).toContain('background: var(--surface-selected-accent);');
    }
    expect(read('features/markdown/editor/codemirror/table/integration/tableSelectionOverlay.css')).toContain('border: 2px solid var(--border-accent)');
    expect(read('design-system/styles/base.css')).toContain('outline: 2px solid var(--border-accent);');
    expect(read('design-system/styles/base.css')).toContain('outline-offset: 2px;');
    expect(read('features/collection/components/media/CollectionMedia.css')).not.toContain('inset 0 0 0 1px var(--border-accent)');
    expect(read('features/collection/components/entry/CollectionEntryProperties.css')).not.toContain('collection-entry-properties--action');
    expect(read('features/tasks/page/TaskDueDateButton.tsx')).toContain('<Button');
  });
});


describe('shared brand primitive contract', () => {
  it('keeps the exact approved brand ramp in app and public site', () => {
    const expected = [['50','#eff7ff'],['100','#dbecff'],['200','#b3d7fd'],['300','#8bc1fa'],['400','#60aaf6'],['500','#498ee9'],['600','#3472db'],['700','#2a58a9'],['800','#1f3f7a'],['900','#15284e'],['950','#101d39']];
    for (const path of [join(src, 'design-system/tokens.css'), join(site, 'tokens.css')]) {
      const css = readFileSync(path, 'utf8');
      expect([...css.matchAll(/--brand-(\d+):\s*([^;]+);/g)].map(([, step, hex]) => [step, hex])).toEqual(expected);
    }
  });

  it('retires the unused legacy accent primitives in production sources', () => {
    const remaining = [...sourceFiles(src), ...sourceFiles(site)]
      .filter(path => /--accent-(?:light|dark|hover)\b/.test(readFileSync(path, 'utf8')));
    expect(remaining).toEqual([]);
  });
});



describe('shared red primitive contract', () => {
  it('keeps the same ordered red palette in app and public site', () => {
    const expected = [['50','#fff1f2'],['100','#ffe0e3'],['200','#fbc2c9'],['300','#f58b96'],['400','#ec4c5a'],['450','#d95662'],['500','#d43b4d'],['600','#cf3544'],['700','#c93648'],['750','#b63f4e'],['800','#a52a3a'],['900','#711b2a'],['950','#45101b']];
    for (const path of [join(src, 'design-system/tokens.css'), join(site, 'tokens.css')]) {
      const css = readFileSync(path, 'utf8');
      expect([...css.matchAll(/--red-(\d+):\s*([^;]+);/g)].map(([, step, hex]) => [step, hex])).toEqual(expected);
    }
  });

  it('keeps app-owned red semantic roles on primitives and out of raw colour declarations', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      expect([...css.matchAll(/--(?:surface-danger|foreground-danger|foreground-code|calendar-accent):\s*([^;]+);/g)]).toHaveLength(8);
      expect(css).not.toMatch(/--(?:surface-danger|foreground-danger|foreground-code|calendar-accent):\s*#/);
    }
    expect(readFileSync(join(src, 'components/date-label/DateLabel.css'), 'utf8')).toContain('background: var(--calendar-accent)');
    expect(readFileSync(join(src, 'shared/icon/svg/calendar-dot.svg'), 'utf8')).toContain('fill="var(--calendar-accent, currentColor)"');
    expect(readFileSync(join(src, 'design-system/TagColors.ts'), 'utf8')).toContain("border: 'var(--red-500)'");
  });
});

describe('shared accent foreground contract', () => {
  it('uses a white checked switch thumb and the on-brand foreground for table handles and checkbox glyphs', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('components/switch/Switch.css')).toMatch(/\.switch--checked \.switch__thumb\s*\{[^}]*background:\s*var\(--neutral-0\)/);
    const handles = read('features/markdown/editor/codemirror/table/integration/tableHandleOverlay.css');
    expect(handles).toMatch(/\.cm-table-column-handle,\s*\.cm-table-row-handle\s*\{\s*background:\s*var\(--table-handle-resting-accent, var\(--brand-300\)\);/);
    const themeCss = read('design-system/theme.css');
    expect(themeCss).not.toContain('--accent-muted:');
    expect(handles).toMatch(/\[data-theme='dark'\] :is\(\.cm-table-column-handle, \.cm-table-row-handle\)\s*\{[^}]*--table-handle-resting-accent:\s*var\(--brand-700\);/);
    expect(handles).toMatch(/\.cm-table-column-handle-hit:hover ~ \.cm-table-column-handle,\s*\.cm-table-row-handle-hit:hover ~ \.cm-table-row-handle,\s*\.cm-table-column-selected \.cm-table-column-handle,\s*\.cm-table-row-selected \.cm-table-row-handle\s*\{\s*background:\s*var\(--border-accent\);/);
    expect(handles).toMatch(/\.cm-table-column-handle-button,\s*\.cm-table-row-handle-button\s*\{[^}]*color:\s*var\(--foreground-on-brand\);\s*background:\s*var\(--border-accent\);\s*box-shadow:\s*0 0 0 3px var\(--surface-primary\);/);
    expect(handles).toMatch(/\.cm-table-column-handle-icon,\s*\.cm-table-row-handle-icon\s*\{\s*display:\s*block;\s*width:\s*100%;\s*height:\s*100%;\s*\}/);
    expect(handles).toMatch(/\.cm-table-drag-ghost :is\(\.cm-table-column-handle-button, \.cm-table-row-handle-button\)\s*\{[^}]*visibility:\s*visible;[^}]*scale\(1\)/);
    for (const path of [
      'shared/icon/svg/checkbox-checked.svg',
      'shared/icon/svg/checkbox-indeterminate.svg',
      'features/markdown/editor/codemirror/task/TaskCheckboxWidget.ts',
      'features/markdown/render/renderMarkdownBlocks.tsx',
    ]) {
      expect(read(path)).toContain('stroke="var(--foreground-on-brand, #FFF)"');
      expect(read(path)).not.toContain('--icon-on-accent');
    }
  });

  it('meets 4.5:1 contrast for the approved filled button colour pairs', () => {
    const luminance = (hex: string) => {
      const channels = hex.match(/[\da-f]{2}/gi)!.map((part) => {
        const v = parseInt(part, 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
    };
    for (const [background, foreground] of [['3472db', 'ffffff'], ['60aaf6', '1a1a1a']]) {
      const a = luminance(background!);
      const b = luminance(foreground!);
      expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });
});


describe('shared inset border recipes', () => {
  it('uses the existing border colours at the approved inset thicknesses in both themes', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const themes = [...css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)];
      expect(themes.map((match) => match[1]).sort()).toEqual(['dark', 'light']);
      for (const [, theme, body] of themes) {
        expect(Object.fromEntries([...body!.matchAll(/--ring-([\w-]+):\s*([^;]+);/g)]
          .map(([, role, value]) => [role, value?.trim()]))).toEqual({
          outer: theme === 'dark' ? '0 0 0 1px rgba(0, 0, 0, 0.12)' : '0 0 0 1px rgba(0, 0, 0, 0.04)',
          inner: theme === 'dark' ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.06)' : 'inset 0 0 0 1px #ffffff',
        });
      }
    }
  });
});


describe('shared entry colour contract', () => {
  it('removes redundant global entry foreground aliases from app and public-site sources', () => {
    const retiredEntry = /--entry-(?:text|icon)-foreground\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredEntry.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('preserves local entry roles and resolves default text and icons to secondary foreground', () => {
    const entry = readFileSync(join(src, 'components/entry/Entry.css'), 'utf8');
    const sidebar = readFileSync(join(src, 'app/layouts/sidebar/Sidebar.css'), 'utf8');
    expect(entry).toContain('--entry-foreground: var(--foreground-secondary);');
    expect(entry).toContain('--entry-muted-foreground: var(--foreground-tertiary);');
    expect(entry).toContain('--entry-selected-foreground: var(--foreground-primary);');
    expect(entry).toContain('--entry-hover-surface: var(--surface-hover);');
    expect(entry).toContain('--entry-selected-surface: var(--surface-selected);');
    expect(sidebar).toContain('--sidebar-entry-icon-foreground: var(--foreground-secondary);');
  });
});


describe('shared underline colour contract', () => {
  it('retires the three former underline tokens throughout app and public-site sources', () => {
    const retiredUnderline = /--(?:link-underline|md-wiki-underline|md-link-underline)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredUnderline.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('keeps two shared underline roles with unchanged theme-specific colour recipes', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const themes = [...css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)];
      expect(themes.map((match) => match[1]).sort()).toEqual(['dark', 'light']);
      for (const [, theme, body] of themes) {
        const values = Object.fromEntries([...body!.matchAll(/--underline-([\w-]+):\s*([^;]+);/g)]
          .map(([, role, value]) => [role, value?.replace(/\s+/g, ' ').trim()]));
        expect(values).toEqual({
          neutral: theme === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgb( from var(--foreground-tertiary) r g b / var(--opacity-low) )',
          accent: 'color-mix(in srgb, var(--accent) 50%, transparent)',
        });
      }
    }
  });

  it('shares underline colours across the editor, wiki component, collection and link controls', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    for (const path of [
      'components/wiki/Wiki.css',
      'app/layouts/page/reference/Reference.css',
      'features/collection/properties/CollectionSource.css',
      'features/collection/components/note/preview/NotePageCanvas.css',
      'features/markdown/editor/MarkdownEditor.css',
    ]) {
      expect(read(path)).toContain('text-decoration-color: var(--underline-neutral);');
    }
    for (const path of [
      'components/button/Button.css',
      'components/property-list/PropertyList.css',
      'features/collection/components/note/preview/NotePageCanvas.css',
      'features/markdown/editor/MarkdownEditor.css',
    ]) {
      expect(read(path)).toContain('text-decoration-color: var(--underline-accent);');
    }
    expect(readFileSync(join(site, 'site.css'), 'utf8')).toContain('text-decoration-color: var(--underline-accent);');
  });
});


describe('shared Markdown marker colour contract', () => {
  it('retires the dedicated marker colour token throughout app and public-site sources', () => {
    const retiredMarker = /--md-marker-foreground\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredMarker.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('preserves the shared marker styling hook and uses tertiary for editor and card markers', () => {
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    const preview = readFileSync(join(src, 'features/collection/components/note/preview/NotePageCanvas.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor \.cm-marker\s*\{[^}]*color:\s*var\(--foreground-tertiary\)/);
    expect(preview).toContain('color: var(--foreground-tertiary, currentColor);');
  });
});


describe('shared highlight colour contract', () => {
  it('retires the four former Markdown highlight tokens throughout app and public-site sources', () => {
    const retiredHighlight = /--md-(?:highlight-surface|compact-highlight-surface|highlight-shadow-inline|reveal-highlight-surface)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredHighlight.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('preserves the permanent highlight surface and editor-local inline extension', () => {
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    const preview = readFileSync(join(src, 'features/collection/components/note/preview/NotePageCanvas.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor \.tok-highlight\s*\{[^}]*background:\s*var\(--surface-highlight\);[^}]*box-shadow:\s*var\(--surface-highlight\) -2px 0 0,\s*var\(--surface-highlight\) 2px 0 0;/);
    expect(preview).toMatch(/\.note-page-canvas \.rich-markdown-highlight\s*\{[^}]*background:\s*var\(--surface-highlight\)/);
  });

  it('preserves the separate transient accent reveal recipes and consumer references', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      for (const [, , body] of css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)) {
        const value = body!.match(/--surface-selected-accent:\s*([^;]+);/)?.[1]?.replace(/\s+/g, ' ').trim();
        expect(value).toBe(`color-mix( in srgb, var(--surface-brand) ${path === join(src, 'design-system/theme.css') ? 10 : 12}%, transparent )`);
      }
    }
    for (const path of [
      'components/entry/Entry.css',
      'features/markdown/editor/MarkdownEditor.css',
      'features/markdown/editor/codemirror/embed/NoteEmbedWidget.css',
      'features/markdown/editor/codemirror/media-presentation/invalidEmbedCard.css',
    ]) {
      expect(readFileSync(join(src, path), 'utf8')).toContain('background-color: var(--surface-selected-accent);');
    }
  });
});


describe('shared link foreground contract', () => {
  it('retires feature-specific link foreground tokens throughout app and public-site sources', () => {
    const retiredLink = /--md-(?:wiki-foreground|wiki-icon-foreground|link-foreground)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredLink.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('preserves neutral internal link roles and uses the semantic accent foreground across app blue text consumers', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const editor = read('features/markdown/editor/MarkdownEditor.css');
    const source = read('features/collection/properties/CollectionSource.css');
    const preview = read('features/collection/components/note/preview/NotePageCanvas.css');
    expect(editor).toMatch(/\.cm-editor \.tok-wikilink\s*\{[^}]*color:\s*var\(--foreground-primary\)/);
    // Collection Source is trailing metadata: inherit the shared Button foreground, like the due date.
    expect(read('components/button/Button.css')).toMatch(/\.button\s*\{[^}]*color:\s*var\(--foreground-secondary\)/);
    expect(source).not.toMatch(/\.button\.collection-source\s*\{[^}]*\bcolor\s*:/);
    expect(source).not.toMatch(/\.collection-source__label\s*\{[^}]*?(?:^|[;{])\s*color\s*:/);
    expect(read('features/tasks/helpers/renderTasksByDate.css')).toMatch(/\.button\.task-row__due\.is-overdue\s*\{[^}]*color:\s*var\(--foreground-danger\)/);
    expect(source).toMatch(/\.collection-source__icon\s*\{[^}]*color:\s*var\(--foreground-tertiary\)/);
    expect(read('features/collection/components/entry/CollectionEntryProperties.css')).not.toContain('collection-entry-properties--wiki');
    expect(preview).toMatch(/\.note-page-canvas \.rich-markdown-wikilink\s*\{[^}]*color:\s*var\(--foreground-primary\)/);
    expect(editor).toMatch(/\.cm-editor \.tok-link\s*\{[^}]*color:\s*var\(--foreground-accent\)/);
    for (const path of [
      'components/entry/SearchEntry.css',
      'components/button/Button.css',
      'components/property-list/PropertyList.css',
      'features/collection/components/note/preview/NotePageCanvas.css',
    ]) {
      expect(read(path)).toContain('color: var(--foreground-accent);');
    }
    expect(readFileSync(join(site, 'site.css'), 'utf8')).toContain('a { color: var(--accent);');
    const button = read('components/button/Button.css');
    expect(button).toContain(".button.button--link:not(:disabled):is(:focus-visible, :where(html[data-overlay-input='keyboard'] .overlay) :focus) {\n  outline: none;\n  text-decoration: none;\n  box-shadow: inset 0 -2px 0 var(--border-accent);\n}");
    expect(read('features/settings/about-page/AboutPage.tsx')).toContain('isLink');
    expect(read('features/settings/about-page/AboutPage.css')).not.toContain('text-decoration-color:');

  });
});


describe('shared tag and date colour contract', () => {
  it('retires feature-specific tag and date colour tokens throughout app and public-site sources', () => {
    const retiredBadge = /--md-(?:tag|date)-(?:surface|foreground)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredBadge.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('uses subtle accent for editor and preview tags, preserving neutral pills and date colours', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const editor = read('features/markdown/editor/MarkdownEditor.css');
    const preview = read('features/collection/components/note/preview/NotePageCanvas.css');
    expect(editor).toMatch(/\.cm-editor \.tok-tag\s*\{[^}]*color:\s*var\(--foreground-accent\);[^}]*background:\s*var\(--surface-accent-subtle\)/);
    expect(preview).toMatch(/\.note-page-canvas \.rich-markdown-tag\s*\{[^}]*background:\s*var\(--surface-accent-subtle\);[^}]*color:\s*var\(--foreground-accent\)/);
    const dateRule = editor.match(/\.cm-editor \.tok-date\s*\{([^}]+)\}/)?.[1]?.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(dateRule).toContain('color: var(--foreground-tertiary);');
    expect(dateRule).not.toMatch(/(?:^|;)\s*background(?:-color)?\s*:/);
    expect(preview).toMatch(/\.note-page-canvas \.rich-markdown-date\s*\{[^}]*color:\s*var\(--foreground-tertiary\)/);
    expect(read('components/property-list/Pill.css')).toContain('color: var(--foreground-secondary);\n  background-color: var(--pill-surface);');
    expect(read('components/property-list/PropertyList.css')).toMatch(/\.property-list__tag-suggestion\s*\{[^}]*color:\s*var\(--foreground-tertiary\)/);
  });
});


describe('shared inline code colour contract', () => {
  it('retires feature-specific inline code colour and inset tokens throughout app and public-site sources', () => {
    const retiredCode = /--md-inline-code-(?:surface|foreground(?:-1)?|inset)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredCode.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('uses the shared code foreground, layer and thin inset without changing preview ownership', () => {
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    const preview = readFileSync(join(src, 'features/collection/components/note/preview/NotePageCanvas.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor \.tok-code\s*\{[^}]*color:\s*var\(--foreground-code\);[^}]*background:\s*var\(--surface-layer\);[^}]*box-shadow:\s*var\(--border-inset-subtle\);/);
    expect(preview).toMatch(/\.note-page-canvas \.rich-markdown-code\s*\{[^}]*background:\s*var\(--surface-layer\);[^}]*color:\s*var\(--foreground-code\)/);
  });
});


describe('shared media resize handle colour contract', () => {
  it('retires feature-specific handle colour tokens throughout app and public-site sources', () => {
    const retiredHandle = /--md-(?:img|pdf)-resize-handle\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredHandle.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('shares the secondary foreground for both media corners without changing handle geometry', () => {
    const shared = readFileSync(join(src, 'features/markdown/editor/codemirror/media-presentation/embedLayout.css'), 'utf8');
    const image = readFileSync(join(src, 'features/markdown/editor/codemirror/image/ImageWidget.css'), 'utf8');
    for (const [corner, side] of [['right', 'end'], ['left', 'start']]) {
      const rule = shared.match(new RegExp('\\.cm-editor \\.cm-media-resize-handle--corner-' + corner + '\\s*\\{([^}]+)\\}'))?.[1];
      expect(rule).toContain(corner + ': var(--space-2);');
      expect(rule).toContain('bottom: var(--space-2);');
      expect(rule).toContain('width: 12px;');
      expect(rule).toContain('height: 12px;');
      expect(rule).toContain('border-inline-' + side + ': 2px solid var(--foreground-secondary);');
      expect(rule).toContain('border-block-end: 2px solid var(--foreground-secondary);');
      expect(image).not.toMatch(new RegExp('\\.cm-image-container \\.cm-media-resize-handle--corner-' + corner + '\\s*\\{[^}]*border-'));
    }
  });
});


describe('shared horizontal rule and embed surface contract', () => {
  it('retires the four former rule and card aliases throughout app and public-site sources', () => {
    const retiredCard = /--(?:md-hr-line|md-embed-surface|fenced-code-surface|md-card-inset-border)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => retiredCard.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('shares the strong border across horizontal rules, raised surface for code and resolved embeds, and secondary surface for table fade', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const editor = read('features/markdown/editor/MarkdownEditor.css');
    const preview = read('features/collection/components/note/preview/NotePageCanvas.css');
    const note = read('features/markdown/editor/codemirror/embed/NoteEmbedWidget.css');
    const pdf = read('features/markdown/editor/codemirror/pdf/PdfEmbedWidget.css');
    const table = read('features/markdown/editor/codemirror/table/integration/tableWidget.css');
    expect(editor).toMatch(/\.cm-editor \.cm-fenced-code-bg::before\s*\{[^}]*background:\s*var\(--surface-raised\);/);
    expect(note).toMatch(/\.cm-media-block\.cm-note-embed::before\s*\{[^}]*background:\s*var\(--surface-raised\);/);
    expect(pdf).toMatch(/background:\s*var\(--surface-raised\);/);
    expect(editor).toMatch(/\.cm-editor \.cm-hr-labeled__rule\s*\{[^}]*background:\s*var\(--md-divider-color\)/);
    expect(preview).toContain('border-top: 1px solid var(--md-divider-color);');
    expect(preview).toContain('border: 1px solid var(--border-structural);');
    expect(table).toContain('--cm-table-border-color: var(--border-structural);');
    expect(table).toContain('--cm-table-fade-surface: var(--surface-secondary);');
    // The existing background painters share one scoped elevation rule.
    const elevation = editor.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').match(/\.cm-editor \.cm-fenced-code-bg:not\(\.cm-note-embed__content \*\)::before,\s*\.cm-editor \.cm-media-block\.cm-note-embed:not\(\.cm-note-embed--nested\):not\(\.cm-note-embed__content \*\)::before,\s*\.cm-editor \.cm-pdf-embed-container:not\(\.cm-note-embed__content \*\)\s*\{([^}]+)\}/)?.[1];
    expect(elevation).toContain('box-shadow: var(--ring-inner), var(--ring-outer), var(--shadow-sm);');
    expect(editor).toMatch(/\.cm-note-embed__content \.cm-fenced-code-bg::before\s*\{[^}]*box-shadow:\s*var\(--border-inset-subtle\);/);
    expect(pdf).toMatch(/\.cm-note-embed__content \.cm-pdf-embed-container\s*\{[^}]*box-shadow:\s*var\(--border-inset-subtle\);/);
    expect(editor).not.toMatch(/\.cm-fenced-code-bg--folded::before\s*\{/);
    expect(note).not.toMatch(/\.cm-note-embed--collapsed::before\s*\{[^}]*box-shadow:\s*var\(--border-inset-subtle\)/);
  });

  it('keeps nested resolved notes flat and uses one raised invalid placeholder at every depth', () => {
    const note = readFileSync(join(src, 'features/markdown/editor/codemirror/embed/NoteEmbedWidget.css'), 'utf8');
    const invalid = readFileSync(join(src, 'features/markdown/editor/codemirror/media-presentation/invalidEmbedCard.css'), 'utf8');
    expect(note).toMatch(/\.cm-note-embed\.cm-note-embed--nested::before\s*\{[^}]*background-color:\s*transparent;[^}]*box-shadow:\s*none/);
    expect(note).toMatch(/\.cm-note-embed--nested\.cm-note-embed--collapsed::before\s*\{[^}]*background:\s*none;[^}]*box-shadow:\s*none/);
    const invalidRule = invalid.match(/\.cm-editor \.cm-invalid-embed::before\s*\{([^}]+)\}/)?.[1];
    expect(invalidRule).toContain('background: var(--surface-secondary);');
    expect(invalidRule).not.toMatch(/(?:^|;)\s*(?:box-shadow|border(?:-width)?)\s*:/);
    expect(invalid).not.toMatch(/\.cm-note-embed__content \.cm-invalid-embed::before\s*\{/);
    const image = readFileSync(join(src, 'features/markdown/editor/codemirror/image/ImageWidget.css'), 'utf8');
    expect(image).not.toMatch(/background(?:-color)?:\s*var\(--surface-raised\)/);
    expect(invalid).toMatch(/\.cm-editor \.cm-reveal-line--visible > \.cm-invalid-embed::before\s*\{[^}]*background-color:\s*var\(--surface-selected-accent\)/);
  });
});


describe('shared pill surface contract', () => {
  it('uses the standard keyboard outline only on interactive pills and keeps read-only pill lists unclipped', () => {
    const pill = readFileSync(join(src, 'components/property-list/Pill.css'), 'utf8');
    const properties = readFileSync(join(src, 'components/property-list/PropertyList.css'), 'utf8');
    expect(pill).toContain(".pill[role='button']:focus-visible,\n:where(html[data-overlay-input='keyboard'] .overlay) .pill[role='button']:focus {\n  outline: 2px solid var(--border-accent);\n  outline-offset: 2px;\n}");
    expect(properties).toContain('.property-list__value .entry__content > span:has(> .pill-list) {\n  overflow: visible;\n}');
    expect(pill).toMatch(/\.pill__label\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;/);
  });

  it('removes the global pill surface alias and keeps the remaining state variable local to Pill.css', () => {
    const pillPath = join(src, 'components/property-list/Pill.css');
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => /--pill-surface\b/.test(readFileSync(path, 'utf8')));
    expect(remaining).toEqual([pillPath]);
  });

  it('shares the accent tag base and hover strength and preserves the composable Entry hover treatment', () => {
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor \.tok-tag:hover\s*\{\s*background:\s*color-mix\(\s*in srgb,\s*var\(--surface-accent-subtle\),\s*rgb\(var\(--state-base\)\) var\(--state-hover-strength\)\s*\);\s*\}/);
    const pill = readFileSync(join(src, 'components/property-list/Pill.css'), 'utf8');
    const avatar = readFileSync(join(src, 'components/space-avatar/SpaceAvatar.css'), 'utf8');
    expect(pill).toMatch(/\.pill\s*\{[^}]*--pill-base:\s*var\(--surface-tertiary\);[^}]*--pill-surface:\s*color-mix\(\s*in srgb,\s*var\(--surface-tertiary\) 98%,\s*rgb\(var\(--state-base\)\) 2%\s*\);[^}]*background-color:\s*var\(--pill-surface\)/);
    expect(pill).toMatch(/\.pill\[role='button'\]:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\)\s*\{[^}]*--pill-surface:\s*color-mix\(\s*in srgb,\s*var\(--pill-base\),\s*rgb\(var\(--state-base\)\) var\(--state-hover-strength\)\s*\)/);
    expect(pill).toMatch(/\.entry-force-hover:not\(\.entry-disabled\) \.pill\s*\{[^}]*background:\s*color-mix\(\s*in srgb,\s*var\(--pill-surface\),\s*rgb\(var\(--state-base\)\) 6%\s*\)/);
    expect(pill).toMatch(/\.pill\.pill--accent-subtle\s*\{[^}]*--pill-base:\s*var\(--surface-accent-subtle\);[^}]*color:\s*var\(--foreground-accent\)/);
    expect(pill).toMatch(/\.pill\.pill--accent-solid\s*\{[^}]*--pill-base:\s*var\(--surface-brand\);[^}]*color:\s*var\(--foreground-on-brand\)/);
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      expect(css).toContain('--foreground-accent: var(--brand-400);');
      expect(css).toContain('--foreground-accent: var(--brand-700);');
    }
    expect(pill).toMatch(/\.pill\.pill--editing\s*\{[^}]*background:\s*none;/);
    expect(avatar).toMatch(/\.space__initial\s*\{[^}]*background-color:\s*var\(--surface-tertiary\);[^}]*background-color:\s*color-mix\(\s*in srgb,\s*var\(--surface-tertiary\),\s*rgb\(var\(--state-base\)\) 4%\s*\)/);
    expect(avatar).toMatch(/\.entry-force-hover:not\(\.entry-disabled\) \.space__initial\s*\{[^}]*background:\s*color-mix\(\s*in srgb,\s*var\(--surface-tertiary\),\s*rgb\(var\(--state-base\)\) 8%\s*\)/);
  });
});


describe('shared interaction surface contract', () => {
  it('retires obsolete state colours and duplicate strengths across sources', () => {
    const obsolete = /--state-(?:hover-strength-(?:medium|strong)|selected-strength|hover(?!-strength\b)(?:-strong)?|selected(?:-accent)?)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => obsolete.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('uses one 4% hover strength and 6% neutral selection in both themes', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      for (const [, theme, body] of css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)) {
        expect(body).toContain('--state-hover-strength: 4%;');
        expect(body).toContain('--surface-hover: rgb(var(--state-base) / var(--state-hover-strength));');
        expect(body).toContain('--surface-selected: rgb(var(--state-base) / 6%);');
        expect(body).toContain('--state-base: ' + (theme === 'dark' ? '255 255 255;' : '0 0 0;'));
      }
    }
  });

  it('keeps neutral selection stable and preserves the distinct collection selection tint', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const tabs = read('components/tabs/Tabs.css');
    const entry = read('components/entry/Entry.css');
    const buttons = read('components/button/Button.css');
    expect(tabs).toMatch(/\.tabs--ghost \.tab--active\s*\{[^}]*background:\s*var\(--surface-selected\)/);
    expect(tabs).not.toMatch(/\.tabs--ghost \.tab--active:hover\s*\{/);
    expect(entry).toContain(".entry-interactive:not(.entry-disabled):not(.entry-selected):is(:hover, :focus-visible, :where(html[data-overlay-input='keyboard'] .overlay) :focus, :where(html[data-overlay-input='keyboard']) :where([data-entry-row-navigation]):focus)");
    expect(buttons).toMatch(/\.button:not\(:disabled\):is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\),\s*\.button:not\(:disabled\):where\(\.button--ghost\.button--default:not\(\.button--link\)\[aria-haspopup='menu'\]\)\[aria-expanded='true'\]\s*\{[^}]*background:\s*var\(--surface-hover\)/);
    expect(buttons).toMatch(/\.button\.button--active:not\(:disabled\):is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\)\s*\{[^}]*background:\s*var\(--surface-selected\)/);
    expect(read('components/switch/Switch.css')).toMatch(/\.switch\s*\{[^}]*background:\s*var\(--surface-tertiary\)/);
    expect(read('features/collection/components/collectionTokens.css')).toContain('--collection-selected-surface: rgba(35, 131, 226, 0.15);');
  });
});


describe('shared danger colour contract', () => {
  it('retires the danger-first aliases throughout app and public-site sources', () => {
    const obsolete = /--danger-(?:surface|foreground(?:-on-surface)?)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => obsolete.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('preserves the overdue task class and danger date while using the neutral checkbox outline', () => {
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    expect(editor).toContain(".cm-editor .cm-task-checkbox.cm-task-overdue[aria-checked='false'] {\n  color: var(--foreground-tertiary);");
    expect(editor).toMatch(/\.cm-editor \.cm-task-checkbox\s*\{[^}]*background:\s*transparent;[^}]*color:\s*var\(--foreground-tertiary\);/);
    expect(readFileSync(join(src, 'features/markdown/editor/editorSurfaceStyles.ts'), 'utf8')).toContain("import '@components/checkbox/Checkbox.css';");
    expect(editor).toContain('.cm-editor .tok-date.cm-task-overdue {\n  color: var(--foreground-danger);');
    expect(readFileSync(join(src, 'components/checkbox/Checkbox.css'), 'utf8')).not.toContain('cm-task-overdue');
  });

  it('uses the readable danger foreground on neutral error messages and the on-danger foreground on filled buttons', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('components/welcome-screen/WelcomeScreen.css')).toMatch(/\.welcome-screen__error\s*\{[^}]*color:\s*var\(--foreground-danger\)/);
    expect(read('components/missing-space-dialog/MissingSpaceDialog.css')).toMatch(/\.missing-space__error\s*\{[^}]*color:\s*var\(--foreground-danger\)/);
    const button = read('components/button/Button.css');
    expect(button).toMatch(/\.button--danger\s*\{[^}]*color:\s*var\(--foreground-on-danger\);[^}]*background:\s*var\(--surface-danger\)/);
    expect(button).toMatch(/\.button--danger:not\(:disabled\):is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\)\s*\{[^}]*var\(--surface-danger\),\s*rgb\(var\(--state-base\)\) var\(--state-hover-strength\)/);
  });

  it('maintains at least 4.5:1 white text contrast on the danger fill at rest and on hover', () => {
    const luminance = (rgb: number[]) => rgb.map((v) => v / 255)
      .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      for (const [, theme, body] of css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)) {
        const primitive = body!.match(/--surface-danger:\s*var\(--(red-\d+)\);/)?.[1];
        expect(primitive).toBeDefined();
        const tokens = readFileSync(path === join(src, 'design-system/theme.css') ? join(src, 'design-system/tokens.css') : join(site, 'tokens.css'), 'utf8');
        const hex = tokens.match(new RegExp('--' + primitive + ':\\s*#([0-9a-f]{6});'))?.[1];
        expect(hex).toBeDefined();
        const rgb = hex!.match(/../g)!.map((v) => parseInt(v, 16));
        const strength = Number(body!.match(/--state-hover-strength:\s*([\d.]+)%/)?.[1]) / 100;
        const hover = rgb.map((v) => v * (1 - strength) + (theme === 'dark' ? 255 : 0) * strength);
        for (const colour of [rgb, hover]) {
          expect(1.05 / (luminance(colour) + 0.05)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });
});


describe('component-local selected tab surface contract', () => {
  it('keeps the selected tab alias exclusively in Tabs.css', () => {
    const tabPath = join(src, 'components/tabs/Tabs.css');
    const consumers = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => /--tab-selected-surface\b/.test(readFileSync(path, 'utf8')));
    expect(consumers).toEqual([tabPath]);
  });

  it('preserves the filled, ghost and flat selected tab treatments', () => {
    const css = readFileSync(join(src, 'components/tabs/Tabs.css'), 'utf8');
    expect(css).toMatch(/\.tabs--filled\s*\{[^}]*--tab-selected-surface:\s*var\(--surface-selected\)/);
    expect(css).toMatch(/\[data-theme='light'\] \.tabs--filled\s*\{[^}]*--tab-selected-surface:\s*var\(--surface-primary\)/);
    expect(css).toMatch(/\.tabs--filled \.tab--active\s*\{[^}]*background:\s*var\(--tab-selected-surface\)/);
    expect(css).toMatch(/\.tabs--ghost \.tab--active\s*\{[^}]*background:\s*var\(--surface-selected\);[^}]*box-shadow:\s*none/);
    expect(css).toMatch(/\.tabs--flat \.tab--active\s*\{[^}]*background:\s*transparent/);
    expect(css).toMatch(/\.tabs--flat \.tab--active::before\s*\{[^}]*background:\s*var\(--foreground-primary\)/);
    expect(css).toMatch(/(?:^|\n)\.tab--active\s*\{[^}]*color:\s*var\(--foreground-primary\);/);
    expect(css).toMatch(/\.tabs--filled \.tab--active\s*\{[^}]*background:\s*var\(--tab-selected-surface\);[^}]*box-shadow:\s*var\(--ring-inner\),\s*var\(--ring-outer\),\s*var\(--shadow-sm\)/);
  });
});


describe('calendar colour and content indicator contract', () => {
  it('retires redundant calendar aliases from app and public-site sources', () => {
    const obsolete = /--calendar-(?:on-accent-foreground|surface|foreground|muted-foreground|today-foreground|weekday-foreground|hover-surface|selected-surface|selected-foreground|today-selected-surface|today-selected-foreground)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => obsolete.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('maps calendar red and its on-colour independently to shared primitives by theme', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const themes = [...css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)];
      expect(themes.map((match) => match[1]).sort()).toEqual(['dark', 'light']);
      for (const [, theme, body] of themes) {
        expect(body).toContain(`--calendar-accent: var(--red-${theme === 'dark' ? 400 : 700});`);
        expect(body).toContain(`--foreground-on-calendar: var(--neutral-${theme === 'dark' ? 900 : 0});`);
      }
    }
  });

  it('uses calendar fill only for selected today, neutral fill otherwise, and preserves neutral hover, press and 4px dots', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const css = read('components/calendar/components/date/Date.css');
    expect(css).toMatch(/\.calendar-cell:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\]\) :focus\):not\(:disabled\):not\(\.calendar-cell--selected\)\s*\{[^}]*background:\s*var\(--surface-hover\)/);
    expect(css).toMatch(/\.calendar-cell:active:not\(:disabled\):not\(\.calendar-cell--selected\)\s*\{[^}]*background:\s*var\(--surface-selected\)/);
    expect(css).toMatch(/\.calendar-cell--selected\s*\{[^}]*background:\s*var\(--surface-selected\);[^}]*color:\s*var\(--foreground-primary\)/);
    expect(css).not.toMatch(/var\(--(?:surface-brand|foreground-on-brand|surface-accent-subtle|surface-selected-accent)\)/);
    expect(css).toMatch(/\.calendar-cell--today\s*\{[^}]*color:\s*var\(--calendar-accent\);[^}]*font-weight:\s*var\(--fw-semibold\)/);
    expect(css.indexOf('.calendar-cell--outside-month {')).toBeLessThan(css.indexOf('.calendar-cell--today {'));
    expect(css.indexOf('.calendar-cell--today {')).toBeLessThan(css.indexOf('.calendar-cell--selected {'));
    expect(css).toMatch(/\.calendar-cell--today\.calendar-cell--selected\s*\{[^}]*background:\s*var\(--calendar-accent\);[^}]*color:\s*var\(--foreground-on-calendar\)/);
    expect(css.match(/background:\s*var\(--calendar-accent\)/g)).toHaveLength(1);
    expect(css).toMatch(/\.calendar-cell__dot\s*\{[^}]*width:\s*4px;[^}]*height:\s*4px;[^}]*background:\s*var\(--foreground-tertiary\);[^}]*border-radius:\s*50%/);
    expect(css).not.toMatch(/^\.calendar-cell--selected \.calendar-cell__dot\s*\{/m);
    expect(css).toMatch(/\.calendar-cell--today\.calendar-cell--selected \.calendar-cell__dot\s*\{[^}]*background:\s*var\(--foreground-on-calendar\);[^}]*opacity:\s*var\(--opacity-medium\)/);
    expect(css).toMatch(/\.calendar-cell__indicator\s*\{[^}]*bottom:\s*3px;[^}]*left:\s*50%;[^}]*transform:\s*translateX\(-50%\)/);
    expect(css).toMatch(/\.calendar-cell--outside-month\s*\{[^}]*color:\s*var\(--foreground-tertiary\)/);
    expect(read('features/tasks/helpers/renderTasksByDate.css')).toMatch(/background:\s*var\(--surface-brand\);\s*color:\s*var\(--foreground-on-brand\)/);
  });
});


describe('shared checkbox and switch accent contract', () => {
  it('retires the checkbox accent alias throughout app and public-site sources', () => {
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => /--checkbox-accent\b/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('uses the shared accent for checkbox icons and the brand surface for checked switches', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    const checkbox = read('components/checkbox/Checkbox.css');
    expect(checkbox).toMatch(/\.checkbox\s*\{[^}]*color:\s*var\(--foreground-tertiary\)/);
    expect(checkbox).toMatch(/\.checkbox--checked\s*\{[^}]*color:\s*var\(--accent\)/);
    expect(read('components/menu/MenuItem.css')).toMatch(/\.menu__item :is\(\[data-icon='checkboxChecked'\], \[data-icon='checkboxIndeterminate'\]\)\s*\{\s*color:\s*var\(--accent\)/);
    expect(read('features/markdown/editor/MarkdownEditor.css')).toMatch(/\.cm-editor \.cm-task-checkbox\[aria-checked='true'\]\s*\{\s*color:\s*var\(--accent\)/);
    expect(read('features/collection/components/note/preview/NotePageCanvas.css')).toMatch(/\.markdown-blocks__task\[data-checked='true'\]\s+\.markdown-blocks__task-box\s*\{\s*color:\s*var\(--accent\)/);
    const switchCss = read('components/switch/Switch.css');
    expect(switchCss).toMatch(/\.switch\s*\{[^}]*background:\s*var\(--surface-tertiary\)/);
    expect(switchCss).toMatch(/\.switch--checked\s*\{[^}]*background:\s*var\(--surface-brand\)/);
    expect(switchCss).toMatch(/\.switch--checked \.switch__thumb\s*\{[^}]*background:\s*var\(--neutral-0\)/);
  });
});


describe('editor caret colour contract', () => {
  it('retires the unused native caret token and preserves the drawn caret foreground', () => {
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => /--editor-caret-color\b/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor\.cm-focused \.cm-cursor\s*\{\s*border-left-color:\s*var\(--foreground-primary\);/);
  });
});


describe('document-range selection surface contract', () => {
  it('retires the old selection surface name throughout app and public-site sources', () => {
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => /--selection-surface\b/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('separates strong native and drawn text selection from subtle semantic blocks and media', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('design-system/styles/base.css')).toMatch(/::selection\s*\{\s*background:\s*var\(--surface-selection\)/);
    const editorTheme = read('features/markdown/editor/codemirror/editorTheme.ts');
    expect(editorTheme).toMatch(/'\.cm-selectionBackground':\s*\{\s*background:\s*'var\(--surface-selection\)'/);
    expect(editorTheme).toMatch(/'&\.cm-focused > \.cm-scroller > \.cm-selectionLayer \.cm-selectionBackground':\s*\{\s*background:\s*'var\(--surface-selection\)'/);
    const media = read('features/markdown/editor/codemirror/blockRangeSelection.css');
    const blocks = read('features/markdown/editor/codemirror/semantic-block-selection/semanticBlockPaint.css');
    expect(media).toMatch(/background:\s*var\(--surface-selected-accent\);\s*opacity:\s*1;/);
    expect(blocks).toMatch(/\.cm-semantic-block-bg::before\s*\{[^}]*background:\s*var\(--surface-selected-accent\);/);
    expect(media).not.toContain('var(--surface-selection)');
    expect(blocks).not.toContain('var(--surface-selection)');
    expect(read('features/collection/components/collectionTokens.css')).toContain('--collection-selected-surface: rgba(35, 131, 226, 0.15);');
  });
});


describe('shared theme-independent opacity contract', () => {
  it('retires the old dimming-strength names in app and public-site sources', () => {
    const obsolete = /--opacity-(?:strong|subtle)\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => obsolete.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('declares the four shared opacity roles once in root primitives, not in the themes', () => {
    for (const [tokens, theme] of [
      [join(src, 'design-system/tokens.css'), join(src, 'design-system/theme.css')],
      [join(site, 'tokens.css'), join(site, 'theme.css')],
    ] as const) {
      const css = readFileSync(tokens, 'utf8');
      expect(css.trimStart()).toMatch(/^:root\s*\{/);
      const declarations = [...css.matchAll(/--opacity-([\w-]+):\s*([^;]+);/g)]
        .map(([, role, value]) => [role, value?.trim()]);
      expect(declarations).toEqual([
        ['low', '30%'], ['medium', '50%'], ['high', '75%'],
        ['disabled', 'var(--opacity-medium)'],
      ]);
      expect(readFileSync(theme, 'utf8')).not.toMatch(/--opacity-[\w-]+:/);
    }
  });

  it('preserves each consumer role without introducing hover or selection state aliases', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('components/drag-ghost/DragGhost.css')).toMatch(/\[data-drag-source='true'\]\s*\{[^}]*opacity:\s*var\(--opacity-low\);[^}]*pointer-events:\s*none/);
    expect(read('components/calendar/components/header/Header.css')).toMatch(/\.calendar-year\s*\{[^}]*opacity:\s*var\(--opacity-low\)/);
    expect(read('features/tags/sidebar/Tag.css')).toMatch(/\.tag__favorite-icon\s*\{[^}]*opacity:\s*var\(--opacity-low\)/);
    // Owner-approved 7 December amendment: editable identity visuals scale
    // instead of dimming; the enclosing click target must not be animated.
    for (const path of [
      'components/space-details/SpaceDetails',
      'features/settings/space-page/SpacePage',
      'app/layouts/page/header/PageHeaderControls',
    ]) {
      expect(read(path + '.tsx')).toContain('icon-picker-trigger');
      expect(read(path + '.tsx')).toContain('icon-picker-trigger__visual');
      expect(read(path + '.css')).not.toMatch(/:hover[^{}]*\{[^}]*opacity:\s*var\(--opacity-high\)/);
    }
    const picker = read('components/icon-picker/IconPicker.css');
    expect(picker).toMatch(/\.icon-picker-trigger\s+\.icon-picker-trigger__visual\s*\{[^}]*transition:\s*transform 180ms ease/);
    expect(picker).toMatch(/\.icon-picker-trigger:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\)\s+\.icon-picker-trigger__visual\s*\{[^}]*transform:\s*scale\(0\.94\)/);
    expect(picker).not.toMatch(/\.icon-picker-trigger:is\(:hover, :focus-visible, :where\(html\[data-overlay-input='keyboard'\] \.overlay\) :focus\)\s*\{[^}]*transform:/);
    expect(picker).not.toMatch(/:hover[^{}]*\{[^}]*opacity:/);
    expect(picker).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?transition:\s*none;[\s\S]*?transform:\s*none;/);
    for (const path of [
      'components/button/Button.css', 'components/entry/Entry.css',
      'components/checkbox/Checkbox.css', 'components/switch/Switch.css',
      'components/caret/Caret.css', 'features/markdown/editor/MarkdownEditor.css',
      'features/markdown/editor/codemirror/pdf/PdfEmbedWidget.css',
    ]) {
      expect(read(path)).toContain('var(--opacity-disabled)');
    }
  });
});


describe('component-local overlay scrim contract', () => {
  it('keeps both scrim roles exclusively in the shared Overlay stylesheet', () => {
    const owner = join(src, 'components/overlay/Overlay.css');
    const consumers = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter((path) => /--overlay-scrim(?:-strong)?\b/.test(readFileSync(path, 'utf8')));
    expect(consumers).toEqual([owner]);
  });

  it('preserves both theme palettes, transparent backdrops and strong tinted overrides', () => {
    const css = readFileSync(join(src, 'components/overlay/Overlay.css'), 'utf8');
    expect(css).toMatch(/\.overlay\s*\{[^}]*--overlay-scrim:\s*rgba\(80, 80, 80, 0\.25\);[^}]*--overlay-scrim-strong:\s*rgba\(80, 80, 80, 0\.6\);/);
    expect(css).toMatch(/\[data-theme='dark'\] \.overlay\s*\{[^}]*--overlay-scrim:\s*rgba\(20, 20, 20, 0\.55\);[^}]*--overlay-scrim-strong:\s*rgba\(20, 20, 20, 0\.8\);/);
    expect(css).toMatch(/\.overlay__backdrop--transparent\s*\{\s*background:\s*transparent;\s*\}/);
    expect(css).toMatch(/\.overlay__backdrop--tinted\s*\{\s*background:\s*var\(--overlay-scrim\);\s*\}/);
    expect(css).toMatch(/\.overlay__backdrop--tinted\.overlay__backdrop--scrim-strong\s*\{\s*background:\s*var\(--overlay-scrim-strong\);\s*\}/);
  });

  it('keeps the theme ancestor above body and owner-scoped overlays, including startup', () => {
    expect(readFileSync(join(src, 'design-system/useTheme.ts'), 'utf8')).toMatch(/const root = document\.documentElement;[\s\S]*?root\.setAttribute\('data-theme', theme\)/);
    expect(readFileSync(join(src, '../index.html'), 'utf8')).toContain("document.documentElement.setAttribute('data-theme', theme)");
    const overlay = readFileSync(join(src, 'components/overlay/Overlay.tsx'), 'utf8');
    // The root theme also covers owner-scoped child portals inside a
    // body-mounted modal. Preserve both actual portal destinations.
    expect(overlay).toContain('setOpening({ target: document.body })');
    expect(overlay).toContain('target: outlet?.isConnected && origin && outlet.contains(origin) ? outlet : document.body');
    expect(overlay).toMatch(/createPortal\([\s\S]*,\s*portalTarget\s*\)/);
  });
});


describe('raised surface elevation and finish', () => {
  it('retires extra-small and extra-large elevation in app and public-site sources', () => {
    const consumers = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')]
      .filter(path => /--shadow-(?:xs|xl)\b/.test(readFileSync(path, 'utf8')));
    expect(consumers).toEqual([]);
  });

  it('keeps approved per-theme elevation recipes', () => {
    const app = readFileSync(join(src, 'design-system/theme.css'), 'utf8');
    const web = readFileSync(join(site, 'theme.css'), 'utf8');
    const get = (css: string, name: string) => [...css.matchAll(new RegExp('--shadow-' + name + ':\\s*([^;]+);', 'g'))].map(m => {
      const value = m[1];
      if (value === undefined) throw new Error('Missing shadow token value: ' + name);
      return value.replace(/\s+/g, ' ').replace(/(?<![\d.])\.(\d+)/g, '0.$1').trim();
    });
    // SM preserves the former app XS recipe; DOC shares geometry across themes.
    for (const [name, dark, light] of [
      ['sm', '0 1px 1px 0 rgba(0, 0, 0, 0.08), 0 3px 3px 0 rgba(0, 0, 0, 0.07), 0 6px 4px 0 rgba(0, 0, 0, 0.04), 0 11px 4px 0 rgba(0, 0, 0, 0.01), 0 17px 5px 0 rgba(0, 0, 0, 0)', '0 1px 2px rgba(0, 0, 0, 0.025), 0 3px 6px rgba(0, 0, 0, 0.035)'],
      ['md', '0 2px 4px rgba(0, 0, 0, 0.1), 0 8px 8px rgba(0, 0, 0, 0.09), 0 18px 11px rgba(0, 0, 0, 0.05), 0 32px 13px rgba(0, 0, 0, 0.01)', '0px 4px 9px 0px rgba(0, 0, 0, .07), 0px 16px 16px 0px rgba(0, 0, 0, .06), 0px 36px 22px 0px rgba(0, 0, 0, .04), 0px 65px 26px 0px rgba(0, 0, 0, .01), 0px 101px 28px 0px rgba(0, 0, 0, 0)'],
      ['lg', '0 4px 9px rgba(0, 0, 0, 0.12), 0 16px 16px rgba(0, 0, 0, 0.1), 0 36px 22px rgba(0, 0, 0, 0.06), 0 65px 26px rgba(0, 0, 0, 0.02)', '0 4px 8px rgba(0, 0, 0, 0.03), 0 16px 32px rgba(0, 0, 0, 0.05)'],
      ['doc', '0 3px 6px -4px rgba(0, 0, 0, 0.12), 0 8px 16px -10px rgba(0, 0, 0, 0.08)', '0px 3px 6px -4px rgba(0, 0, 0, 0.035), 0px 8px 16px -10px rgba(0, 0, 0, 0.025)'],
    ] as const) {
      const normalizedLight = light.replace(/(?<![\d.])\.(\d+)/g, '0.$1');
      const appDark = name === 'sm' ? dark.replace(', 0 17px 5px 0 rgba(0, 0, 0, 0)', '') : dark;
      const appLight = name === 'md' ? '0 2px 6px rgba(0, 0, 0, 0.025), 0 8px 16px rgba(0, 0, 0, 0.04)' : normalizedLight;
      expect(get(app, name)).toEqual([appDark, appLight]);
      expect(get(web, name)).toEqual([normalizedLight, dark]);
    }




  });

  it('keeps elevation tokens independent of all explicit inner and outer rings', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const declarations = [...css.matchAll(/--shadow-(?:sm|md|lg|doc):\s*([^;]+);/g)];
      expect(declarations).toHaveLength(8);
      for (const [, value] of declarations) {
        expect(value).not.toMatch(/\binset\b|var\(--ring-/);
        expect(value).not.toMatch(/(?:^|,)\s*0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+1px\b/);
      }
    }
  });

  it('keeps page clipping and scrolling intact while elevating the shell', () => {
    const css = readFileSync(join(src, 'app/layouts/page/Page.css'), 'utf8');
    expect(css).toMatch(/\.page\s*\{[^}]*position:\s*relative;[^}]*overflow:\s*hidden;[^}]*box-shadow:\s*var\(--ring-outer\),\s*var\(--shadow-doc\);/);
    expect(css).toMatch(/\.page::after\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*border-radius:\s*inherit;[^}]*box-shadow:\s*var\(--ring-inner\);[^}]*pointer-events:\s*none;[^}]*z-index:\s*3;/);
    expect(css.match(/\.page__document\s*\{([^}]+)\}/)?.[1]).not.toContain('box-shadow:');
    expect(css).not.toMatch(/var\(--shadow-(?:inner|ring)\)/);
    const publicPage = readFileSync(join(site, 'site.css'), 'utf8');
    expect(publicPage).toMatch(/\.page__document\s*\{[^}]*box-shadow:\s*var\(--ring-inner\),\s*var\(--ring-outer\), var\(--shadow-doc\);/);
    expect(css).toMatch(/\.page__content\s*\{[^}]*overflow-y:\s*auto;[^}]*overflow-x:\s*hidden/);
  });

  it('preserves the shared alert boundary and keeps drag ghosts without inset borders', () => {
    const alert = readFileSync(join(src, 'components/alert/Alert.css'), 'utf8');
    expect(alert).toMatch(/\.alert\s*\{[^}]*box-shadow:\s*var\(--ring-inner\),\s*var\(--ring-outer\), var\(--shadow-sm\)/);
    const sidebar = readFileSync(join(src, 'app/layouts/sidebar/Sidebar.tsx'), 'utf8');
    expect(sidebar).toMatch(/<Alert[\s\S]*?title="New update available"/);
    for (const path of ['components/drag-ghost/DragGhost.css', 'features/markdown/editor/codemirror/table/integration/tableDragGhost.css']) {
      const css = readFileSync(join(src, path), 'utf8');
      expect(css).toContain('var(--shadow-lg)');
      expect(css).not.toMatch(/var\(--ring-/);
    }
  });
});


describe('simplified raised surface boundaries', () => {
  it('retires separate inner and ring tokens from app and public site', () => {
    const files = [...sourceFiles(src), ...sourceFiles(site), join(src, '../index.html')];
    const remaining = files.filter(path => /--shadow-(?:inner|ring)\b/.test(readFileSync(path, 'utf8')));
    expect(remaining).toEqual([]);
  });

  it('reuses established inset boundaries without changing elevation levels', () => {
    const expected = [
      ['components/menu/Menu.css', 'md'],
      ['components/confirmation/Confirmation.css', 'lg'],
      ['components/date-picker/DatePicker.css', 'md'],
      ['components/picker-list/PickerList.css', 'md'],
      ['components/property-list/PropertyList.css', 'sm'],
      ['features/markdown/editor/codemirror/completion-popup/completionPopupTheme.ts', 'md'],
      ['features/collection/components/entry/CollectionEntry.css', 'sm'],
    ] as const;
    for (const [path, elevation] of expected) {
      expect(readFileSync(join(src, path), 'utf8')).toContain(
        'var(--ring-inner), var(--ring-outer), var(--shadow-' + elevation + ')',
      );
    }
    const cover = readFileSync(join(src, 'app/layouts/page/cover/Page.Cover.css'), 'utf8');
    expect(cover).toMatch(/\.page__cover__actions\s*\{[^}]*background:\s*var\(--surface-raised\);/);
    expect(readFileSync(join(src, 'features/collection/components/entry/CollectionEntry.css'), 'utf8')).toMatch(/\.collection-entry__actions\s*\{[^}]*background:\s*var\(--surface-raised\);/);
    expect(cover).toMatch(/box-shadow: var\(--ring-inner\),\s*var\(--ring-outer\), var\(--shadow-sm\);/);
    expect(readFileSync(join(src, 'components/input/Input.css'), 'utf8')).toContain('box-shadow: var(--border-inset-strong);');
    expect(readFileSync(join(src, 'components/property-list/PillListEditor.css'), 'utf8')).toContain('box-shadow: var(--border-inset-strong);');
  });
});


describe('flat and elevated surface roles', () => {
  it('keeps flat component boundaries independent from elevated rings', () => {
    const flat = [
      'components/button/Button.css',
      'components/input/Input.css',
      'components/property-list/PillListEditor.css',
      'components/property-list/Pill.css',
      'components/switch/Switch.css',
      'components/space-details/SpaceDetails.css',
    ];
    for (const path of flat) {
      const css = readFileSync(join(src, path), 'utf8');
      expect(css).toMatch(/var\(--border-inset-(?:subtle|medium|strong)\)/);
      expect(css).not.toMatch(/var\(--ring-(?:inner-[\w-]+|outer)\)/);
    }
    // The mixed editor stylesheet also owns flat inline-code and nested-code boundaries.
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor \.tok-code\s*\{[^}]*box-shadow:\s*var\(--border-inset-subtle\);/);
    for (const path of ['embed/NoteEmbedWidget.css', 'pdf/PdfEmbedWidget.css', 'media-presentation/invalidEmbedCard.css']) {
      expect(readFileSync(join(src, 'features/markdown/editor/codemirror', path), 'utf8')).not.toMatch(/var\(--ring-(?:inner-[\w-]+|outer)\)/);
    }
    for (const path of [
      'shared/thumbnail/AppThumbnail.css',
      'features/markdown/editor/codemirror/image/ImageWidget.css',
      'features/collection/components/media/CollectionMedia.css',
    ]) {
      const css = readFileSync(join(src, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css).not.toMatch(/box-shadow\s*:|var\(--border-inset-|var\(--ring-/);
    }
    const controls = readFileSync(join(src, 'features/markdown/editor/codemirror/media-presentation/MediaFloatingControls.css'), 'utf8');
    const group = readFileSync(join(src, 'components/button/ButtonGroup.css'), 'utf8');
    const factory = readFileSync(join(src, 'features/markdown/editor/codemirror/media-presentation/createBlockControlButton.ts'), 'utf8');
    expect(factory).toContain("controls.classList.add('button-group--raised', 'cm-embed-controls'");
    expect(group).toContain('var(--ring-inner), var(--ring-outer), var(--shadow-sm)');
    expect(controls).not.toMatch(/box-shadow\s*:|var\(--ring-/);
  });
});


describe('consolidated border roles', () => {
  it('does not reference retired border or ring strengths in production sources', () => {
    const retired = /--(?:border-(?:medium|inset-medium)|ring-inner-(?:subtle|medium|strong))\b/;
    const remaining = [...sourceFiles(src), ...sourceFiles(site)]
      .filter(path => retired.test(readFileSync(path, 'utf8')));
    expect(remaining).toEqual([]);
  });
  it('shares a scoped Markdown divider colour across editor and preview while keeping table and page separators independent', () => {
    const divider = readFileSync(join(src, 'features/markdown/markdownDivider.css'), 'utf8');
    expect(divider).toMatch(/\.cm-editor,\s*\.note-page-canvas\s*\{[^}]*--md-divider-color:\s*var\(--neutral-600\)/);
    expect(divider).toMatch(/\[data-theme='light'\] \.cm-editor,\s*\[data-theme='light'\] \.note-page-canvas\s*\{[^}]*--md-divider-color:\s*var\(--neutral-300\)/);
    const canvas = readFileSync(join(src, 'features/collection/components/note/preview/NotePageCanvas.css'), 'utf8');
    expect(canvas).toContain("@import '../../../../markdown/markdownDivider.css';");
    expect(canvas).toContain('border-top: 1px solid var(--md-divider-color);');
    expect(canvas).toContain('border: 1px solid var(--border-structural);');
    const editor = readFileSync(join(src, 'features/markdown/editor/MarkdownEditor.css'), 'utf8');
    expect(editor).toMatch(/\.cm-editor \.cm-hr-line::after\s*\{[^}]*background:\s*var\(--md-divider-color\)/);
    expect(editor).toContain("@import '../markdownDivider.css';");
    expect(editor).not.toContain('var(--border-subtle)');
    expect(editor).not.toContain('var(--border-structural)');
    expect(editor.match(/var\(--md-divider-color\)/g)).toHaveLength(10);
    const reference = readFileSync(join(src, 'app/layouts/page/reference/Reference.css'), 'utf8');
    expect(reference).toContain('background-color: var(--border-subtle);');
    for (const path of [join(src, 'app/layouts/page/PageDivider.css'), join(site, 'page-divider.css')]) {
      const css = readFileSync(path, 'utf8');
      expect(css).toContain('var(--border-subtle)');
      expect(css).not.toMatch(/var\(--border-(?:strong|structural)\)/);
    }
  });
});
