/**
 * Core architecture baseline (ADR-080). Diagnostic only; no filesystem writes,
 * native calls, user Spaces, timing thresholds or CI/test-suite integration.
 * From apps/app: node --expose-gc --max-old-space-size=8192 --import tsx scripts/benchmark-core.ts [sizes...]
 * Default sizes: 1000 10000 50000. Compare identical runs on the same machine.
 */
import { performance } from 'node:perf_hooks';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { FrontmatterParser } from '../src/core/vault/ingest/FrontmatterParser';
import { VaultBuilder } from '../src/core/vault/ingest/VaultBuilder';
import { VaultPath } from '../src/core/vault/ingest/VaultPath';
import type { VaultScanResult } from '../src/core/vault/ingest/VaultScanResult';
import { VaultQuery } from '../src/core/vault/queries/VaultQuery';
import { TaskBuilder } from '../src/core/vault/knowledge/TaskBuilder';
import { PageIndex } from '../src/core/vault/knowledge/PageIndex';
import { LinkResolver } from '../src/core/vault/knowledge/LinkResolver';
import { DocumentRegistry } from '../src/core/engine/DocumentRegistry';
import type { Page } from '../src/core/vault/models/Page';

const ROOT = '/synthetic-clutter-core';
const SEED = 7919;
const SAMPLES = 15;
const BUILD_SAMPLES = 3;
const WARMUP = 3;
const sizes = process.argv.slice(2).map(Number);
if (sizes.length === 0) sizes.push(1000, 10000, 50000);
if (sizes.some(n => !Number.isSafeInteger(n) || n < 100 || n > 50000)) {
  throw new Error('Sizes must be integers between 100 and 50000.');
}
if (!global.gc) throw new Error('Run with --expose-gc to measure retained memory.');

function memory() {
  global.gc!();
  const { heapUsed, arrayBuffers, rss } = process.memoryUsage();
  return { heapUsed, arrayBuffers, rss };
}

function report(name: string, durations: number[], checksum: number) {
  const sorted = [...durations].sort((a, b) => a - b);
  const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1]!;
  console.log(JSON.stringify({
    metric: name, samples: durations.length,
    medianMs: percentile(0.5), p95Ms: percentile(0.95),
    minMs: sorted[0], maxMs: sorted.at(-1), checksum,
  }));
}

function measure(name: string, run: () => number, samples = SAMPLES, warmups = WARMUP, prepare = () => {}) {
  for (let i = 0; i < warmups; i++) { prepare(); run(); }
  const durations: number[] = [];
  let checksum = 0;
  for (let i = 0; i < samples; i++) {
    prepare();
    const start = performance.now();
    checksum += run();
    durations.push(performance.now() - start);
  }
  report(name, durations, checksum);
}

function fixture(size: number): VaultScanResult {
  const parser = new FrontmatterParser();
  const groupCount = Math.ceil(size / 100);
  const dirs: VaultScanResult['directories'] = [];
  const addFolder = (path: string, parentPath: string, id: string) =>
    dirs.push({ path, parentPath, frontmatter: { id } });
  for (const name of ['Projects', 'Archive', 'Templates', 'Assets']) {
    addFolder(ROOT + '/' + name, ROOT, name);
  }
  for (let i = 0; i < groupCount; i++) {
    addFolder(ROOT + '/Projects/Group ' + i, ROOT + '/Projects', 'group-' + i);
  }
  const directory = (i: number) =>
    i % 20 === 0 ? ROOT + '/Archive' : i % 25 === 0 ? ROOT + '/Templates'
      : ROOT + '/Projects/Group ' + Math.floor(i / 100);
  const path = (i: number) => directory(i) + '/Note ' + i + '.md';
  const pages: VaultScanResult['pages'] = [];
  const files: VaultScanResult['files'] = [];
  for (let i = 0; i < size; i++) {
    const target = (i * SEED + 17) % size;
    const targetPath = VaultPath.withoutExtension(VaultPath.relativeTo(path(target), ROOT));
    const fragment = i % 20 === 1 ? '#Overview' : i % 20 === 2 ? '#^detail' : '';
    const body = '# Overview\n\nProject detail ^detail\n\n#project-' + (i % 40) +
      '\n\n[[' + targetPath + fragment + ']]\n' +
      (i % 3 !== 0 ? '\n- [ ] Review note @2026-12-01\n' : '') +
      (i % 5 === 0 ? '- [x] Completed item\n' : '') +
      (i % 10 === 0 ? '\n![](Assets/Photo ' + Math.floor(i / 10) + '.png)\n' : '');
    const parsed = parser.parse('---\nid: page-' + i + '\naliases: [Alias ' + (i % 200) + ']\n---\n' + body);
    pages.push({
      path: path(i), directoryPath: directory(i), frontmatter: parsed.frontmatter,
      frontmatterAnalysis: parsed.frontmatterAnalysis, content: parsed.body, analysis: parsed.analysis,
    });
    if (i % 10 === 0) {
      files.push({ path: ROOT + '/Assets/Photo ' + Math.floor(i / 10) + '.png', directoryPath: ROOT + '/Assets', kind: 'image' });
    }
  }
  return { rootPath: ROOT, directories: dirs, pages, files };
}

function count<T>(items: Iterable<T>): number {
  let total = 0;
  for (const _item of items) total++;
  return total;
}

function run(size: number) {
  console.log(JSON.stringify({ workload: 'core-v1', notes: size, seed: SEED }));
  const beforeFixture = memory();
  const startFixture = performance.now();
  const scan = fixture(size);
  report('synthetic generation + real parse', [performance.now() - startFixture], scan.pages.length);
  const afterFixture = memory();
  let generated = 0;
  const builder = new VaultBuilder({ generate: () => 'generated-' + generated++ });
  // Warm the same construction path once, excluding this result from memory samples.
  builder.build(scan);
  const builds: number[] = [];
  let vault = builder.build(scan).vault;
  for (let i = 0; i < BUILD_SAMPLES; i++) {
    const start = performance.now();
    vault = builder.build(scan).vault;
    builds.push(performance.now() - start);
  }
  report('VaultBuilder construction (pre-parsed)', builds, vault.pageCount);
  const afterBuild = memory();
  console.log(JSON.stringify({ fixtureCounts: { pages: scan.pages.length, folders: scan.directories.length, resources: scan.files.length },
    memory: { beforeFixture, afterFixture, afterBuild }, heapDeltaBytes: afterBuild.heapUsed - afterFixture.heapUsed,
    initialTaskCount: vault.taskCount, initialVisibleTasks: count(vault.tasks()) }));
  const query = new VaultQuery(vault);
  const groupCount = Math.min(30, Math.ceil(size / 100));
  const pageId = 'page-1';
  const original = vault.getPage(pageId);
  if (!original) throw new Error('Synthetic page missing');
  let favorite = original.metadata.favorite;
  const replace = () => {
    const page = vault.getPage(pageId)!;
    favorite = !favorite;
    vault.replacePage({ ...page, metadata: { ...page.metadata, favorite } });
    return vault.taskCount;
  };

  measure('replace one page metadata', replace);
  measure('task count', () => { let total = 0; for (let i = 0; i < 1000; i++) total += vault.taskCount; return total; });
  measure('iterate visible tasks', () => count(vault.tasks()));
  measure('root + child queries (up to 30 groups)', () => {
    let total = query.getRootFolders().length + query.getRootPages().length + query.getRootResources().length;
    total += query.getChildFolders('Projects').length + query.getChildResources('Assets').length;
    for (let i = 0; i < groupCount; i++) total += query.getChildPages('group-' + i).length;
    return total;
  });
  const group = vault.getFolder('group-0')!;
  let moved = false;
  measure('move and restore one folder subtree', () => {
    const folder = vault.getFolder(group.id)!;
    moved = !moved;
    vault.moveFolder(folder.id, moved ? ROOT + '/Projects/Group zero moved' : group.path, group.parentId);
    return vault.taskCount;
  }, 10, 2);
  if (moved) vault.moveFolder(group.id, group.path, group.parentId);
  const activePages = Array.from(vault.pages()).filter(page => !vault.isPageEffectivelyArchived(page));
  const linkIndex = new PageIndex(activePages, ROOT);
  const resolver = new LinkResolver();
  const fragmentLinks = activePages.flatMap(page => page.analysis.links).filter(link => link.heading || link.blockReference).slice(0, 500);
  console.log(JSON.stringify({ fragmentLinks: fragmentLinks.length, indexedPages: activePages.length, folderQueriesPerSample: groupCount + 5 }));
  measure('resolve fragment WikiLinks (up to 500)', () => resolver.resolve(fragmentLinks, linkIndex).filter(link => link.status === 'resolved').length);
  measure('first graph read after mutation', () => vault.knowledgeGraph().edges.length, 5, 1, () => { replace(); });
  measure('100 cached graph reads', () => { let total = 0; for (let i = 0; i < 100; i++) total += vault.knowledgeGraph().edges.length; return total; });

  // Work counters run separately from timed samples. Counts observed at these
  // interfaces, not inferred total CPU operations or an end-to-end UI benchmark.
  let taskBuilderVisits = 0;
  const originalBuild = TaskBuilder.prototype.build;
  TaskBuilder.prototype.build = function(pages: Iterable<Page>) {
    function* counted() { for (const page of pages) { taskBuilderVisits++; yield page; } }
    return originalBuild.call(this, counted());
  };
  try { replace(); } finally { TaskBuilder.prototype.build = originalBuild; }
  let exposedPageVisits = 0;
  const originalPages = vault.pages;
  vault.pages = function* () {
    for (const page of originalPages.call(vault)) { exposedPageVisits++; yield page; }
  };
  try { for (let i = 0; i < groupCount; i++) query.getChildPages('group-' + i); }
  finally { vault.pages = originalPages; }
  console.log(JSON.stringify({ workCounters: { taskBuilderVisitsForOneReplace: taskBuilderVisits, exposedPagesIteratorYieldsForChildQueries: exposedPageVisits, childQueries: groupCount } }));

  // Engine lifecycle only: not an EffectivePageState / Workspace benchmark.
  measure('registry open/subscribe/close 100 sessions', () => {
    const registry = new DocumentRegistry();
    for (let i = 0; i < 100; i++) {
      const id = 'session-' + i;
      const session = registry.open(id, '# Note');
      const unsubscribe = session.subscribe(() => {});
      registry.close(id);
      unsubscribe();
    }
    registry.clear();
    if (registry.size !== 0) throw new Error('Registry did not clear');
    return 100;
  });
  console.log(JSON.stringify({ finalMemory: memory(), finalTaskCount: vault.taskCount, finalVisibleTasks: count(vault.tasks()) }));
}

console.log(JSON.stringify({ diagnostic: 'ADR-080 core-v1', node: process.version, platform: platform(), arch: arch(),
  osRelease: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, physicalMemoryBytes: totalmem(), samples: SAMPLES, warmup: WARMUP, buildSamples: BUILD_SAMPLES }));
// Small unreported-as-baseline warm-up is unnecessary: each metric warms its own path.
for (const size of sizes) run(size);
