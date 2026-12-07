import type { SnapshotResolvers } from './SnapshotRenderSurface';
import type { DateFormatChoice } from '@shared/helpers/time/dateFormatPreference';

type Resolver<K extends keyof SnapshotResolvers> = NonNullable<ReturnType<NonNullable<SnapshotResolvers[K]>>>;
type WithoutAction<T> = T extends unknown ? Omit<T, 'activate'> : never;
type Observations<K extends keyof SnapshotResolvers> = readonly (
  readonly [Parameters<Resolver<K>>, WithoutAction<ReturnType<Resolver<K>>>]
)[];

/** Bounded bytes for an exact local resolver URL, never a filesystem path or
 * a new fetch instruction for the renderer. */
export interface FrozenSnapshotMedia {
  readonly url: string;
  readonly mime: string;
  readonly sha256: string;
  readonly base64?: string;
  /** Only the native staged media protocol, never an original URL. */
  readonly transportUrl?: string;
}

/** Frozen semantic observations from existing Space resolvers, not a second
 * lookup model. The service will gather/revalidate these with its fingerprint.
 */
export interface SnapshotRenderJob {
  readonly pageId: string;
  readonly markdown: string;
  readonly theme: 'light' | 'dark';
  readonly appearance: {
    readonly italicFont: boolean;
    readonly tableHeaderRow: boolean;
    readonly tableHeaderColumn: boolean;
    readonly preserveBulletStyle: boolean;
    readonly emojiLists: boolean;
    readonly dateFormat: DateFormatChoice;
    readonly locale: string;
    readonly timeZone: string;
  };
  readonly wikiLinks: Observations<'resolveWikiLink'>;
  readonly embedImages: Observations<'resolveEmbedImage'>;
  readonly embedPdfs: Observations<'resolveEmbedPdf'>;
  readonly pageEmbeds: Observations<'resolvePageEmbed'>;
  readonly images: Observations<'resolveImageSrc'>;
  readonly tags: Observations<'resolveTag'>;
  readonly frozenMedia?: readonly FrozenSnapshotMedia[];
}

function lookup<A extends unknown[], T>(
  entries: readonly (readonly [A, T])[],
  missing: () => never,
): (...args: A) => T {
  const values = new Map(entries.map(([args, value]) => [JSON.stringify(args), value]));
  return (...args) => values.get(JSON.stringify(args)) ?? missing();
}

/** Unknown inputs are not silently rendered as missing notes. They invalidate
 * the capture; this also catches a dependency the future producer missed.
 */
export function createSnapshotResolvers(job: SnapshotRenderJob, onMissing: () => void): SnapshotResolvers {
  const missing = (): never => {
    onMissing();
    throw new Error('Snapshot resolution input is incomplete');
  };
  const wiki = lookup(job.wikiLinks, missing);
  const tags = lookup(job.tags, missing);
  const imageEmbed = lookup(job.embedImages, missing);
  const pdfEmbed = lookup(job.embedPdfs, missing);
  const page = lookup(job.pageEmbeds, missing);
  const image = lookup(job.images, missing);
  const activate = () => {};
  const media = new Map((job.frozenMedia ?? []).map(item => [item.url, item]));
  const frozenUrl = (url: string) => {
    const item = media.get(url);
    if (!item) return missing();
    if (item.transportUrl !== undefined) {
      const valid = item.mime === 'application/pdf'
        ? /^clutter-snapshot-media:\/\/localhost\/\d+\/\d+\/[1-9]\d*$/.test(item.transportUrl)
        : item.mime === 'image/svg+xml'
          ? /^clutter-snapshot-vector:\/\/localhost\/\d+\/\d+\/[1-9]\d*$/.test(item.transportUrl)
          : item.mime === 'image/png' &&
            /^clutter-snapshot-media:\/\/localhost\/image\/\d+\/\d+\/[1-9]\d*$/.test(item.transportUrl);
      if (!valid || item.base64 !== undefined) return missing();
      return item.transportUrl;
    }
    if (item.base64 === undefined) return missing();
    return 'data:' + item.mime + ';base64,' + item.base64;
  };
  return {
    resolveWikiLink: () => (...args) => {
      const value = wiki(...args);
      if (value.status !== 'resolved') return { ...value, activate };
      const identity = value.iconUrl ? { iconUrl: frozenUrl(value.iconUrl) } : {};
      // A note has a custom identity, never an asset preview. Narrow before
      // rebuilding the frozen observation so the resolver preserves its union.
      if (value.pageId !== undefined) return { ...value, ...identity, activate };
      return {
        ...value,
        ...(value.previewUrl && { previewUrl: frozenUrl(value.previewUrl) }),
        ...identity,
        activate,
      };
    },
    resolveTag: () => (...args) => ({ ...tags(...args), activate }),
    resolveEmbedImage: () => (...args) => {
      const value = imageEmbed(...args);
      return value.status === 'image' ? { ...value, url: frozenUrl(value.url) } : value;
    },
    resolveEmbedPdf: () => (...args) => {
      const value = pdfEmbed(...args);
      return value.status === 'pdf' ? { ...value, url: frozenUrl(value.url) } : value;
    },
    resolvePageEmbed: () => (...args) => {
      const value = page(...args);
      return value.status === 'resolved' && value.iconUrl ? { ...value, iconUrl: frozenUrl(value.iconUrl) } : value;
    },
    resolveImageSrc: () => (...args) => {
      const value = image(...args);
      if (value.status === 'unresolved') return { status: 'reference-only' };
      if (value.status !== 'resolved') return missing();
      return { ...value, url: frozenUrl(value.url) };
    },
    resolveDate: () => () => ({ activate }),
  };
}
