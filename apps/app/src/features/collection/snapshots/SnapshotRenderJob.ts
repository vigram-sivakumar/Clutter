import type { SnapshotResolvers } from './SnapshotRenderSurface';
import type { DateFormatChoice } from '@shared/helpers/time/dateFormatPreference';

type Resolver<K extends keyof SnapshotResolvers> = NonNullable<ReturnType<NonNullable<SnapshotResolvers[K]>>>;
type WithoutAction<T> = T extends unknown ? Omit<T, 'activate'> : never;
type Observations<K extends keyof SnapshotResolvers> = readonly (
  readonly [Parameters<Resolver<K>>, WithoutAction<ReturnType<Resolver<K>>>]
)[];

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
  return {
    resolveWikiLink: () => (...args) => ({ ...wiki(...args), activate }),
    resolveTag: () => (...args) => ({ ...tags(...args), activate }),
    resolveEmbedImage: () => imageEmbed,
    resolveEmbedPdf: () => pdfEmbed,
    resolvePageEmbed: () => page,
    resolveImageSrc: () => image,
    resolveDate: () => () => ({ activate }),
  };
}
