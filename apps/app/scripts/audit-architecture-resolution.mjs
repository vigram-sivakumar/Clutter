import { existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

// Resolve from the owning tsconfig, not the process working directory.
// Exact tracked asset matches are evidence of a path, not TS module resolution.
export function createAuditResolver(root, tracked, reportDiagnostic = () => {}) {
  const configs = new Map();
  const moduleCaches = new Map();
  const relativePath = path => relative(root, path).split(sep).join('/');
  const fallback = { moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, allowJs: true };
  const diagnostic = (path, error) => reportDiagnostic({
    path: relativePath(path),
    message: ts.flattenDiagnosticMessageText(error.messageText, '\n'),
  });

  function configFor(filename) {
    let dir = dirname(filename);
    while (dir === root || dir.startsWith(root + sep)) {
      const path = resolve(dir, 'tsconfig.json');
      if (tracked.has(relativePath(path)) && existsSync(path)) {
        if (!configs.has(path)) {
          const parsed = ts.readConfigFile(path, ts.sys.readFile);
          if (parsed.error) {
            diagnostic(path, parsed.error);
            configs.set(path, fallback);
          } else {
            const result = ts.parseJsonConfigFileContent(parsed.config, ts.sys, dir, undefined, path);
            for (const error of result.errors) diagnostic(path, error);
            configs.set(path, result.options);
          }
        }
        return { key: path, options: configs.get(path) };
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return { key: root, options: fallback };
  }

  function aliasTargets(specifier, options, key) {
    const base = options.baseUrl ?? options.pathsBasePath ?? (key === root ? root : dirname(key));
    const matches = [];
    for (const [pattern, substitutions] of Object.entries(options.paths ?? {})) {
      const star = pattern.indexOf('*');
      const prefix = star === -1 ? pattern : pattern.slice(0, star);
      const suffix = star === -1 ? '' : pattern.slice(star + 1);
      if (star === -1 ? specifier !== pattern : !specifier.startsWith(prefix) || !specifier.endsWith(suffix) || specifier.length < prefix.length + suffix.length) continue;
      const captured = star === -1 ? '' : specifier.slice(prefix.length, specifier.length - suffix.length);
      matches.push({ exact: star === -1, prefix: prefix.length, paths: substitutions.map(target => resolve(base, target.replace('*', captured))) });
    }
    matches.sort((a, b) => Number(b.exact) - Number(a.exact) || b.prefix - a.prefix);
    return matches[0]?.paths ?? [];
  }

  return function resolveImport(specifier, filename) {
    const { key, options } = configFor(filename);
    if (!moduleCaches.has(key)) moduleCaches.set(key, ts.createModuleResolutionCache(root, x => x, options));
    const result = ts.resolveModuleName(specifier, filename, options, ts.sys, moduleCaches.get(key)).resolvedModule;
    const clean = specifier.split('?')[0];
    const aliases = aliasTargets(clean, options, key);
    const local = clean.startsWith('.') || isAbsolute(clean) || aliases.length > 0 || /^@(?:app|components|features|design-system|styles|core|shared|devtools)\//.test(clean);
    const target = result ? relativePath(result.resolvedFileName) : null;
    if (target !== null && tracked.has(target)) {
      return { target, local, resolved: true, trackedTarget: true, resolution: 'typescript' };
    }
    // Only explicit non-code asset extensions or Vite query imports qualify.
    // Never disguise a failed ordinary TS/JS lookup as a successful resolution.
    if (local && (specifier.includes('?') || /\.(?:css|scss|svg|png|jpe?g|gif|webp|woff2?|ttf|otf|md|html|wasm|pdf)$/i.test(clean))) {
      const candidates = clean.startsWith('.') ? [resolve(dirname(filename), clean)] : isAbsolute(clean) ? [clean] : aliases;
      const asset = candidates.map(relativePath).find(path => tracked.has(path));
      if (asset) return { target: asset, local, resolved: !!result, trackedTarget: true, resolution: 'tracked-asset' };
    }
    return { target: null, local, resolved: !!result, trackedTarget: false, resolution: local ? 'unresolved-local' : 'external' };
  };
}
