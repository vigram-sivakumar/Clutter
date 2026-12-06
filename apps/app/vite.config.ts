import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import path from 'node:path';
import fs from 'node:fs';
import { availableParallelism } from 'node:os';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

// The packages whose grammar the page analyzer depends on. Their resolved
// versions become part of the parsed-note cache fingerprint (ADR-053), so a
// dependency upgrade invalidates cached parse results. This detects version
// changes only, not a modified package at an unchanged version.
const PARSE_DEPENDENCIES = [
  '@lezer/markdown',
  '@lezer/common',
  '@lezer/highlight',
  '@codemirror/language',
  '@codemirror/state',
];

function resolvedPackageVersion(name: string): string {
  const require = createRequire(import.meta.url);
  let directory = path.dirname(require.resolve(name));
  for (;;) {
    const manifest = path.join(directory, 'package.json');
    if (fs.existsSync(manifest)) {
      const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      if (parsed.name === name) return String(parsed.version);
    }
    const parent = path.dirname(directory);
    if (parent === directory)
      throw new Error(`Cannot find package.json for ${name}`);
    directory = parent;
  }
}

const parseDependencyVersions = Object.fromEntries(
  PARSE_DEPENDENCIES.map((name) => [name, resolvedPackageVersion(name)])
);


// Opt-in build diagnostics only. No emitted assets or changes to chunking.
// Entry static reachability is a bundle-size proxy, not WebKit startup time.
// Rollup's renderedLength is pre-final-minification attribution, not bytes
// attributable to a module in the final compressed bundle.
function bundleReport(): Plugin {
  return {
    name: 'clutter-bundle-report',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter(item => item.type === 'chunk');
      const byName = new Map(chunks.map(chunk => [chunk.fileName, chunk]));
      const entryStatic = new Set<string>();
      function visit(name: string) {
        const chunk = byName.get(name);
        if (!chunk || entryStatic.has(name)) return;
        entryStatic.add(name);
        for (const dependency of chunk.imports) visit(dependency);
      }
      for (const chunk of chunks) if (chunk.isEntry) visit(chunk.fileName);
      const moduleGroup = (id: string) => {
        if (id === '\0clutter-emoji-catalogue') return 'emojibase-data';
        const clean = id.replaceAll('\\', '/');
        const marker = '/node_modules/';
        const index = clean.lastIndexOf(marker);
        if (index !== -1) {
          const parts = clean.slice(index + marker.length).split('/');
          return parts[0]?.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? '(unknown package)';
        }
        const app = clean.lastIndexOf('/apps/app/src/');
        return app === -1 ? '(other local or virtual)' : 'app/' + clean.slice(app + '/apps/app/src/'.length).split('/').slice(0, 2).join('/');
      };
      const groups = new Map<string, number>();
      const rows = chunks.map(chunk => {
        const staticEntryReachable = entryStatic.has(chunk.fileName);
        if (staticEntryReachable) {
          for (const [id, module] of Object.entries(chunk.modules)) {
            const group = moduleGroup(id);
            groups.set(group, (groups.get(group) ?? 0) + module.renderedLength);
          }
        }
        return {
          file: chunk.fileName, isEntry: chunk.isEntry, staticEntryReachable,
          rawBytes: Buffer.byteLength(chunk.code), gzipBytes: gzipSync(chunk.code).byteLength,
          moduleCount: Object.keys(chunk.modules).length,
          imports: [...chunk.imports].sort(), dynamicImports: [...chunk.dynamicImports].sort(),
        };
      }).sort((a, b) => a.file.localeCompare(b.file));
      const totals = (selected: typeof rows) => ({
        chunks: selected.length,
        rawBytes: selected.reduce((sum, row) => sum + row.rawBytes, 0),
        gzipBytes: selected.reduce((sum, row) => sum + row.gzipBytes, 0),
      });
      console.log(JSON.stringify({
        diagnostic: 'bundle-v1', node: process.version,
        entryStatic: totals(rows.filter(row => row.staticEntryReachable)),
        allJsChunks: totals(rows),
        entryStaticGroupsByRenderedLength: [...groups].sort((a, b) => b[1] - a[1]),
        chunks: rows,
        note: 'JS chunks at generateBundle only; excludes separately emitted assets/worker/font/CSS bytes and runtime timings. Group lengths are Rollup attribution estimates.',
      }));
    },
  };
}


// EmojiTray is the sole catalogue consumer. Resolve its import to a
// projected virtual module rather than relying on a dependency transform
// (which dev pre-bundling or test externalisation could bypass).
// Keep every entry, original order, search tags and skin variants.
function emojiCatalogueProjection(): Plugin {
  const specifier = 'emojibase-data/en/data.json';
  const virtualId = '\0clutter-emoji-catalogue';
  return {
    name: 'clutter-emoji-catalogue-projection',
    enforce: 'pre',
    resolveId(id) {
      if (id === specifier) return virtualId;
    },
    load(id) {
      if (id !== virtualId) return;
      const filename = createRequire(import.meta.url).resolve(specifier);
      this.addWatchFile(filename);
      const source = JSON.parse(fs.readFileSync(filename, 'utf8'));
      if (!Array.isArray(source)) throw new Error('Expected emojibase catalogue array');
      const projected = source.map(({ hexcode, emoji, label, group, tags, skins }) => ({
        hexcode, emoji, label, group, tags,
        skins: skins?.map(({ tone, emoji }: { tone: unknown; emoji: string }) => ({ tone, emoji })),
      }));
      return 'export default ' + JSON.stringify(projected) + ';';
    },
  };
}

// Hash actual packaged output rather than a manually incremented renderer
// version. Include the whole frontend conservatively: shared chunks, CSS,
// fonts, public assets and workers may all affect the raster.
function snapshotBuildIdentity(): Plugin {
  return {
    name: 'clutter-snapshot-build-identity',
    apply: 'build',
    enforce: 'post',
    writeBundle: {
      order: 'post',
      sequential: true,
      handler(options) {
        if (!options.dir) throw new Error('Snapshot build requires an output directory');
        const output = path.resolve(options.dir);
        const manifest = 'snapshot-build-id.json';
        const hash = createHash('sha256');
        function add(name: string, bytes: Buffer) {
          hash.update(JSON.stringify([name, bytes.length]));
          hash.update(bytes);
        }
        function visit(dir: string) {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
            const absolute = path.join(dir, entry.name);
            const relative = path.relative(output, absolute).split(path.sep).join('/');
            if (relative === manifest) continue;
            if (entry.isDirectory()) visit(absolute);
            else if (entry.isFile()) add(relative, fs.readFileSync(absolute));
            else throw new Error('Unexpected entry in packaged snapshot identity: ' + relative);
          }
        }
        visit(output);
        for (const file of ['src-tauri/src/snapshot_capture.m', 'src-tauri/src/snapshot_capture.rs',
          'src-tauri/build.rs', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json']) {
          add(file, fs.readFileSync(path.resolve(__dirname, file)));
        }
        fs.writeFileSync(path.join(output, manifest), JSON.stringify({ sha256: hash.digest('hex') }) + '\n');
      },
    },
  };
}

// Build target, not a runtime feature switch. Tauri's own before-dev and
// before-build commands select desktop automatically; plain browser builds
// and portable tests retain the browser harness.
const desktopBuild = process.env.CLUTTER_DESKTOP_BUILD === '1';
const notePreviewImport = '@features/collection/components/note/preview/NotePreviewBody';

function excludeBrowserNotePainter(): Plugin {
  return {
    name: 'clutter-desktop-preview-boundary',
    apply: 'build',
    generateBundle(_options, bundle) {
      const forbidden = /\/(?:NotePageCanvas\.(?:tsx|css)|ScaledCanvas\.(?:tsx|css)|renderMarkdownBlocks\.tsx|renderRichMarkdownSpans\.tsx)$/;
      const included = new Set<string>();
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk') {
          for (const id of Object.keys(item.modules)) {
            if (forbidden.test(id.replaceAll('\\\\', '/').split('?')[0]!)) included.add(id);
          }
        } else if (item.fileName.endsWith('.css') &&
          /\.note-page-canvas__(?:page|body|cover)\b|\.scaled-canvas(?:__canvas)?\b/.test(String(item.source))) {
          included.add(item.fileName);
        }
      }
      if (included.size) this.error('Browser-only note painter reached desktop output: ' + [...included].join(', '));
    },
  };
}

export default defineConfig({
  plugins: [emojiCatalogueProjection(), react(), svgr(), snapshotBuildIdentity(), ...(desktopBuild ? [excludeBrowserNotePainter()] : []), ...(process.env.CLUTTER_BUNDLE_REPORT === '1' ? [bundleReport()] : [])],

  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        snapshotRenderer: path.resolve(__dirname, 'snapshot-renderer.html'),
      },
    },
  },

  define: {
    __PARSE_DEPENDENCY_VERSIONS__: JSON.stringify(parseDependencyVersions),
  },

  resolve: {
    alias: {
      // This exact entry must precede the general @features prefix.
      ...(desktopBuild ? { [notePreviewImport]: path.resolve(__dirname, 'src/features/collection/components/note/preview/NotePreviewBody.native.tsx') } : {}),
      '@app': path.resolve(__dirname, 'src/app'),
      '@components': path.resolve(__dirname, 'src/components'),
      '@core': path.resolve(__dirname, 'src/core'),
      '@features': path.resolve(__dirname, 'src/features'),
      '@design-system': path.resolve(__dirname, 'src/design-system'),
      '@styles': path.resolve(__dirname, 'src/design-system/styles'),
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@devtools': path.resolve(__dirname, 'devtools'),
    },
  },

  optimizeDeps: { exclude: ['emojibase-data/en/data.json'] },

  server: {
    // VITE_PORT lets the Tauri dev flow (dev:tauri, tauri.conf.json's
    // beforeDevCommand/devUrl) run its own Vite instance on a different
    // port than the plain web dev server (dev/dev:web, still 5173 by
    // default) — so a real Tauri/WKWebView window can run side-by-side
    // with an already-running web dev server instead of port-conflicting
    // with it.
    port: Number(process.env.VITE_PORT) || 5173,
    strictPort: true,
  },

  test: {
    // Timezone tests change process.env.TZ; use processes rather than worker threads.
    pool: 'forks',
    // Hosted runners have far less CPU/RAM than the development Mac.
    // Preserve process isolation and local tuning; cap hosted CI concurrency
    // without changing test deadlines, discovery or assertions.
    maxWorkers: process.env.CI === 'true' ? Math.max(1, Math.min(2, availableParallelism())) : 8,
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
