// Dedicated internal entry. Never mount App, initialise a Space, subscribe to
// sync/menu events or call native application commands from this document.
import '@design-system/tokens.css';
import '@design-system/theme.css';
import '@design-system/syntax-tokens.css';
import '@styles/base.css';
import '@styles/font.css';
import '@styles/utilities.css';
import { SnapshotRenderSurface } from './SnapshotRenderSurface';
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
document.documentElement.dataset.runtime = 'tauri';
const surface = new SnapshotRenderSurface(parent);
const stopItalic = installMarkdownItalicFontSync();
const stopTable = installTableHeaderSync();
const stopBullet = installPreserveBulletStyleSync();
let active = false;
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
  incomplete = false;
  fontReady = false;
  surface.clear();
  return true;
}

function mount(job: SnapshotRenderJob): true {
  clear();
  if (!job.pageId || typeof job.markdown !== 'string' || !job.markdown.trim()) throw new Error('Missing snapshot source');
  applyAppearance(job);
  const current = generation;
  surface.mount({ pageId: job.pageId, markdown: job.markdown, resolvers: createSnapshotResolvers(job, () => { incomplete = true; }) });
  active = true;
  surface.measure(); // demand the actual used fonts before waiting
  void document.fonts.ready.then(() => { if (current === generation) fontReady = true; });
  return true;
}

function state() {
  if (!active) throw new Error('No active snapshot');
  if (!surface.prepareLayout()) return null;
  if (incomplete) throw new Error('Incomplete snapshot inputs');
  const rect = surface.measure();
  if (!fontReady || document.fonts.status !== 'loaded') return null;
  // Wait for the existing widgets to settle, not just for their boxes to
  // exist. Broken widgets already render their actual shared failure UI.
  for (const media of parent.querySelectorAll<HTMLElement>('.cm-image-container, .cm-pdf-embed')) {
    if (media.closest('[hidden]')) continue;
    if (media.classList.contains('cm-image-container')) {
      const image = media.querySelector<HTMLImageElement>('img.tok-image');
      if (!image?.complete || !image.naturalWidth) return null;
    } else if (!media.querySelector('canvas[data-pdf-painted="true"]')) return null;
  }
  for (const image of parent.querySelectorAll('img')) {
    if (!image.closest('[hidden]') && !image.complete) return null;
  }
  const canonicalWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--editor-width-max'));
  if (!Number.isFinite(canonicalWidth) || Math.abs(rect.width - canonicalWidth) > 0.5 || rect.height <= 0) return null;
  // Provisional useful body cap based on the approved portrait shape.
  const height = Math.min(Math.ceil(rect.height), Math.ceil(rect.width * 1.25));
  observeChanges(observer.takeRecords());
  return {
    generation, revision, x: rect.x, y: rect.y, width: rect.width, height,
    viewportWidth: innerWidth, viewportHeight: innerHeight, dpr: devicePixelRatio,
  };
}

Object.assign(window, { clutterSnapshot: { mount, state, clear } });
window.addEventListener('pagehide', () => {
  observer.disconnect();
  stopItalic(); stopTable(); stopBullet();
  surface.dispose();
}, { once: true });
