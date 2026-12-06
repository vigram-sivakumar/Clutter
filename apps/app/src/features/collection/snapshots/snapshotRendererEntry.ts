// Dedicated internal entry. Never mount App, initialise a Space, subscribe to
// sync/menu events or call native application commands from this document.
import '@design-system/tokens.css';
import '@design-system/theme.css';
import '@design-system/syntax-tokens.css';
import '@styles/base.css';
import '@styles/font.css';
import '@styles/utilities.css';
import { SnapshotRenderSurface, inspectSnapshotMedia, snapshotExpectsForeground } from './SnapshotRenderSurface';
import { snapshotCaptureHeight } from './snapshotGeometry';
import { installSnapshotFrameClock } from './snapshotFrameClock';
import { createSnapshotResolvers, type SnapshotRenderJob } from './SnapshotRenderJob';
import { readMarkdownItalicFont, writeMarkdownItalicFont, installMarkdownItalicFontSync } from '@shared/helpers/markdownItalicFontPreference';
import { readTableHeaderRow, writeTableHeaderRow, readTableHeaderColumn, writeTableHeaderColumn, installTableHeaderSync } from '@shared/helpers/tableHeaderPreference';
import { readPreserveBulletStyle, writePreserveBulletStyle, installPreserveBulletStyleSync } from '@shared/helpers/preserveBulletStylePreference';
import { readEnableEmojiLists, writeEnableEmojiLists } from '@shared/helpers/enableEmojiListsPreference';
import { readDateFormatChoice, writeDateFormatChoice, DATE_FORMAT_CHOICES } from '@shared/helpers/time/dateFormatPreference';

// The marker is installed by the dedicated native builder, not by normal
// app bootstrap. The native bridge independently checks the data store.
if (!(window as Window & { __CLUTTER_SNAPSHOT_RENDERER__?: boolean }).__CLUTTER_SNAPSHOT_RENDERER__) {
  throw new Error('Snapshot entry requires its isolated native host');
}
const root = document.getElementById('snapshot-root');
if (!root) throw new Error('Missing snapshot renderer host');
const parent = root;
// Hidden WebKit documents can stop animation-frame delivery altogether.
// The native serial readiness loop is the clock for this isolated realm,
// not the main application's animation scheduler.
const frameClock = installSnapshotFrameClock(window);
document.documentElement.dataset.runtime = 'tauri';
const surface = new SnapshotRenderSurface(parent);
const stopItalic = installMarkdownItalicFontSync();
const stopTable = installTableHeaderSync();
const stopBullet = installPreserveBulletStyleSync();
let active = false;
let failureReuseSafe = false;
let incomplete = false;
let fontReady = false;
let generation = 0;
let revision = 0;
function observeChanges(records: MutationRecord[]): void {
  // A measurement can set an existing attribute to the same value. Such
  // no-op writes are not a change to the painted job.
  if (records.some(record => {
    if (record.type === 'attributes') {
      return (record.target as Element).getAttribute(record.attributeName!) !== record.oldValue;
    }
    if (record.type === 'characterData') return record.target.textContent !== record.oldValue;
    return true;
  })) revision++;
}
const observer = new MutationObserver(observeChanges);
observer.observe(parent, { subtree: true, childList: true, attributes: true,
  attributeOldValue: true, characterData: true, characterDataOldValue: true });

function applyAppearance(job: SnapshotRenderJob): void {
  if (job.theme !== 'light' && job.theme !== 'dark') throw new Error('Invalid snapshot theme');
  const a = job.appearance;
  if ([a.italicFont, a.tableHeaderRow, a.tableHeaderColumn, a.preserveBulletStyle, a.emojiLists].some(v => typeof v !== 'boolean')
      || !DATE_FORMAT_CHOICES.includes(a.dateFormat)) throw new Error('Invalid snapshot appearance');
  const intl = Intl.DateTimeFormat().resolvedOptions();
  if (intl.locale !== a.locale || intl.timeZone !== a.timeZone) throw new Error('Snapshot locale changed');
  document.documentElement.dataset.theme = job.theme;
  // The native host must use a separate nonpersistent WebKit data store.
  // Reuse the existing preference owners in that isolated document.
  writeMarkdownItalicFont(a.italicFont);
  writeTableHeaderRow(a.tableHeaderRow);
  writeTableHeaderColumn(a.tableHeaderColumn);
  writePreserveBulletStyle(a.preserveBulletStyle);
  writeEnableEmojiLists(a.emojiLists);
  writeDateFormatChoice(a.dateFormat);
  if (readMarkdownItalicFont() !== a.italicFont || readTableHeaderRow() !== a.tableHeaderRow ||
      readTableHeaderColumn() !== a.tableHeaderColumn || readPreserveBulletStyle() !== a.preserveBulletStyle ||
      readEnableEmojiLists() !== a.emojiLists || readDateFormatChoice() !== a.dateFormat) {
    throw new Error('Snapshot preferences unavailable');
  }
}

function clear(): true {
  generation++;
  active = false;
  failureReuseSafe = false;
  incomplete = false;
  fontReady = false;
  surface.clear();
  frameClock.clear();
  return true;
}

function mount(job: SnapshotRenderJob): true {
  clear();
  if (!job.pageId || typeof job.markdown !== 'string' || !job.markdown.trim()) throw new Error('Missing snapshot source');
  applyAppearance(job);
  const current = generation;
  surface.mount({ pageId: job.pageId, markdown: job.markdown, resolvers: createSnapshotResolvers(job, () => { incomplete = true; }) });
  active = true;
  // Failed media jobs can still own asynchronous decode/worker teardown.
  // Only a job with no staged media can prove synchronous failure cleanup
  // using the existing surface lifecycle.
  failureReuseSafe = !job.frozenMedia?.length;
  surface.measure(); // demand the actual used fonts before waiting
  void document.fonts.ready.then(() => { if (current === generation) fontReady = true; });
  return true;
}

function state() {
  if (!active) throw new Error('No active snapshot');
  frameClock.advance(performance.now());
  const layout = surface.prepareLayout();
  if (incomplete) return { status: 'failed', reason: 'resolver-incomplete' };
  if (layout !== 'ready') return { status: 'pending', reason: layout };
  const rect = surface.measure();
  if (!fontReady) return { status: 'pending', reason: 'font-promise' };
  if (document.fonts.status !== 'loaded') return { status: 'pending', reason: 'font-status' };
  const media = inspectSnapshotMedia(parent);
  if (media.status !== 'ready') return media;
  const height = snapshotCaptureHeight(rect.width, rect.height);
  if (height === null) return { status: 'pending', reason: 'geometry' };
  const expectsForeground = snapshotExpectsForeground(parent, new DOMRect(rect.x, rect.y, rect.width, height));
  observeChanges(observer.takeRecords());
  return {
    status: 'ready', generation, revision, x: rect.x, y: rect.y, width: rect.width, height, expectsForeground,
    viewportWidth: innerWidth, viewportHeight: innerHeight, dpr: devicePixelRatio,
  };
}

function clearAfterFailure(): boolean {
  if (!active || !failureReuseSafe) return false;
  return clear();
}

Object.assign(window, { clutterSnapshot: { mount, state, clear, clearAfterFailure } });
window.addEventListener('pagehide', () => {
  observer.disconnect();
  stopItalic(); stopTable(); stopBullet();
  try { surface.dispose(); }
  finally { frameClock.dispose(); }
}, { once: true });
