import { readMarkdownItalicFont, subscribeMarkdownItalicFont } from '@shared/helpers/markdownItalicFontPreference';
import { readTableHeaderRow, readTableHeaderColumn, subscribeTableHeaderRow, subscribeTableHeaderColumn } from '@shared/helpers/tableHeaderPreference';
import { readPreserveBulletStyle, subscribePreserveBulletStyle } from '@shared/helpers/preserveBulletStylePreference';
import { readEnableEmojiLists, subscribeEnableEmojiLists } from '@shared/helpers/enableEmojiListsPreference';
import { readShowTagEmojis, subscribeShowTagEmojis } from '@shared/helpers/showTagEmojisPreference';
import { readDateFormatChoice, subscribeDateFormatChoice } from '@shared/helpers/time/dateFormatPreference';
import { getSystemLocale, subscribeSystemLocale } from '@shared/helpers/time/dateLocale';
import { toISODate } from '@shared/helpers/time/helpers/toISODate';
import type { SnapshotRenderJob } from './SnapshotRenderJob';

export interface SnapshotEnvironment {
  readonly theme: SnapshotRenderJob['theme'];
  readonly appearance: SnapshotRenderJob['appearance'];
  readonly showTagEmojis: boolean;
  readonly day: string;
  readonly userAgent: string;
}

export function readSnapshotEnvironment(): SnapshotEnvironment {
  return {
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    appearance: {
      italicFont: readMarkdownItalicFont(),
      tableHeaderRow: readTableHeaderRow(),
      tableHeaderColumn: readTableHeaderColumn(),
      preserveBulletStyle: readPreserveBulletStyle(),
      emojiLists: readEnableEmojiLists(),
      dateFormat: readDateFormatChoice(),
      locale: getSystemLocale(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    showTagEmojis: readShowTagEmojis(),
    day: toISODate(new Date()),
    userAgent: navigator.userAgent,
  };
}

/** Preference notifications come from the existing owners. Theme follows the
 * actual applied root attribute. A low-frequency check detects calendar-day
 * and timezone changes without scheduling work while identity is unchanged.
 */
export function subscribeSnapshotEnvironment(listener: () => void): () => void {
  let previous = JSON.stringify(readSnapshotEnvironment());
  const check = () => {
    const next = JSON.stringify(readSnapshotEnvironment());
    if (previous === next) return;
    previous = next;
    listener();
  };
  const stops = [
    subscribeMarkdownItalicFont(check), subscribeTableHeaderRow(check),
    subscribeTableHeaderColumn(check), subscribePreserveBulletStyle(check),
    subscribeEnableEmojiLists(check), subscribeShowTagEmojis(check),
    subscribeDateFormatChoice(check), subscribeSystemLocale(check),
  ];
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const timer = setInterval(check, 30_000);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    stops.forEach(stop => stop());
    observer.disconnect();
    clearInterval(timer);
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', check);
  };
}

export interface SnapshotBuildIdentity {
  readonly identity: string;
  readonly persistent: boolean;
}

let build: Promise<SnapshotBuildIdentity> | undefined;
/** Dev/HMR or a missing/invalid build manifest cannot reuse persistent
 * images. Never treat a package version as evidence of actual CSS bytes.
 */
export function readSnapshotBuildIdentity(): Promise<SnapshotBuildIdentity> {
  return build ??= (async () => {
    if (import.meta.env.PROD) {
      try {
        const response = await fetch(new URL('./snapshot-build-id.json', document.baseURI), { cache: 'no-store' });
        if (!response.ok) throw new Error('Missing build identity');
        const manifest: { sha256?: unknown } = await response.json();
        if (typeof manifest.sha256 === 'string' && /^[a-f0-9]{64}$/.test(manifest.sha256)) {
          return { identity: manifest.sha256, persistent: true };
        }
      } catch {
        // Rendering remains available; disk reuse is not.
      }
    }
    return { identity: 'session:' + crypto.randomUUID(), persistent: false };
  })();
}
