import type { Page } from '../models/Page';
import type { Folder } from '../models/Folder';
import type { PageFrontmatter } from './frontmatter';
import { quoteFrontmatterString } from './frontmatter/frontmatterStringValue';
import { formatCoverCredit } from './frontmatter/coverCredit';
import { splitEntryBlocks } from './frontmatter/customFrontmatter';
import { OWNED_FRONTMATTER_KEYS } from './frontmatter/ownedFrontmatterKeys';

/**
 * Formats one block-list item. `aliases` are free text, so they go through
 * quoteFrontmatterString (FrontmatterParser unquotes them back); `tags`
 * written by Clutter follow the tag grammar and stay byte-identical (plain); a tag read
 * from a file that a plain scalar would misread (`a: b`, a leading indicator) is quoted so it reads back unchanged.
 */
function formatListItem(key: string, item: string): string {
  return `  - ${key === 'aliases' || key === 'tags' ? quoteFrontmatterString(item) : item}`;
}

/** The default order of the owned entries of a page that was not read from a file — what every save wrote before entry order was kept. */
const OWNED_WRITE_ORDER = [
  'id',
  'created',
  'modified',
  'favorite',
  'locked',
  'icon',
  'iconImage',
  'cover',
  'coverCredit',
  'coverHidden',
  'coverLayout',
  'coverPositionAbove',
  'coverPositionSide',
  'description',
  'status',
  'archivedAt',
  'originalPath',
  'originalParentId',
  'tags',
  'aliases',
] as const;

/**
 * FrontmatterSerializer is the sole component responsible for converting the canonical `Page` model
 * into persisted YAML. It acts as the persistence boundary between Clutter's metadata model and Markdown files.
 *
 * Deterministic serialization is an architectural requirement to ensure that identical metadata always produces
 * identical output. Serialization should never invent, derive, or validate metadata; it only formats already
 * validated data.
 *
 * It also assembles the canonical persisted Markdown document by combining
 * serialized frontmatter with committed Markdown content.
 *
 * The serializer derives persisted frontmatter from the immutable `Page` model.
 *
 * It supports both serialization of persisted pages (`Page`) and page creation frontmatter (`PageFrontmatter`).
 */
export class FrontmatterSerializer {
  /**
   * Serializes persisted frontmatter during page creation. Array-valued
   * fields (e.g. `tags`) are written as a block list — the same shape
   * FrontmatterParser already reads back and serializePage's own `tags`
   * handling already writes — and omitted entirely while empty, rather
   * than falling through to the scalar `${key}: ${value}` line (which
   * would stringify an array as a bare comma-joined, unparseable value).
   */
  serialize(frontmatter: PageFrontmatter): string {
    const lines = ['---'];

    for (const [key, value] of Object.entries(frontmatter)) {
      if (value === undefined || key === 'unownedLines') {
        continue;
      }

      if (key === 'coverCredit') {
        const credit = formatCoverCredit(value);
        if (credit !== undefined) {
          lines.push(`${key}: ${credit}`);
        }
        continue;
      }

      if (Array.isArray(value)) {
        if (value.length === 0) {
          continue;
        }

        lines.push(`${key}:`);
        for (const item of value) {
          lines.push(formatListItem(key, item));
        }
        continue;
      }

      lines.push(`${key}: ${key === 'iconImage' && typeof value === 'string' ? quoteFrontmatterString(value) : value}`);
    }

    // Raw lines of keys Clutter does not own (custom properties) — only a page created already holding
    // some (a draft whose first change was a property) has any here; written verbatim after the owned keys.
    if (frontmatter.unownedLines) {
      lines.push(...frontmatter.unownedLines);
    }

    lines.push('---');

    return lines.join('\n');
  }

  /**
   * Serializes only defined values from the provided page.
   * The output is intended to be deterministic.
   * Future implementations may support richer YAML features such as arrays,
   * multiline values, escaping, and quoting, while preserving the same public contract.
   */
  serializePage(page: Page): string {
    const lines = ['---'];
    // A system key is written under the spelling the file already uses
    // (`Aliases:`), when it differs from canonical — so a save never
    // rewrites frontmatter the user didn't edit. An edit of that property
    // drops its spelling (PageOperations.updateMetadata), writing the
    // canonical key from then on.
    const spellings = page.metadata.frontmatterKeySpellings ?? {};
    const keyFor = (key: string): string => spellings[key] ?? key;

    // Metadata is serialized in a deterministic order so identical Page models
    // always produce identical persisted output.
    // Future iterations may replace this formatter with a full YAML serializer
    // while preserving the same canonical field ordering.
    // No `type` field: a page's Daily Note vs. Note role is derived from
    // its current path at runtime (Vault.resolvePageType/PageBuilder),
    // never persisted — see the Page.type investigation. Any `type:` line
    // already present in an existing file on disk is inert legacy data,
    // never read back (FrontmatterParser still parses it as an arbitrary
    // field; nothing consumes it for classification) and naturally drops
    // out of this list the next time that file is saved.
    const entries: [string, any][] = [
      ['id', page.id],
      ['favorite', page.metadata.favorite],
      ['locked', page.metadata.locked || undefined],
      ['icon', page.metadata.icon],
      ['iconImage', page.metadata.iconImage],
      ['cover', page.metadata.cover],
      // Omitted unless a valid credit — see coverCredit.ts (ADR-054).
      ['coverCredit', formatCoverCredit(page.metadata.coverCredit)],
      // `|| undefined`, not the bare boolean: unlike favorite (always
      // written, true or false), coverHidden should only ever appear in
      // frontmatter when actually hiding a cover — omitted while false,
      // per the desired before/after shape (a plain `cover: ...` stays
      // that way until Hide is used; it doesn't grow a `coverHidden:
      // false` line on every save).
      ['coverHidden', page.metadata.coverHidden || undefined],
      // Same omit-on-default convention as coverHidden above, keyed to
      // coverLayout's own default ('side') instead of `false`.
      [
        'coverLayout',
        page.metadata.coverLayout === 'side' ? undefined : page.metadata.coverLayout,
      ],
      // Same omit-on-default convention as coverHidden/coverLayout above,
      // keyed to the centered default (50) instead of `false`/`'side'`.
      [
        'coverPositionAbove',
        page.metadata.coverPositionAbove === 50 ? undefined : page.metadata.coverPositionAbove,
      ],
      [
        'coverPositionSide',
        page.metadata.coverPositionSide === 50 ? undefined : page.metadata.coverPositionSide,
      ],
      ['description', page.metadata.description],
      ['status', page.metadata.status],
      ['archivedAt', page.metadata.archivedAt],
      ['originalPath', page.metadata.originalPath],
      ['originalParentId', page.metadata.originalParentId],
    ];

    // Every entry Clutter owns, as its lines, by canonical key.
    const owned = new Map<string, string[]>();

    for (const [key, value] of entries) {
      if (value !== undefined && value !== null) {
        owned.set(key, [`${keyFor(key)}: ${key === 'iconImage' && typeof value === 'string' ? quoteFrontmatterString(value) : value}`]);
      }
    }

    // Block-list array, same shape FrontmatterParser already reads back
    // for `aliases`/`tags` (a `key:` line with no inline value, followed
    // by `  - value` lines) — omitted entirely while empty, the same
    // omit-on-default convention as coverHidden/coverLayout above, so a
    // note with no tags never grows a bare `tags:` line. The exception: an
    // entry the file already has (or a property being listed) in the
    // recorded entry order stays as an explicit empty list (`tags: []`).
    const order = page.metadata.frontmatterEntryOrder;
    const listLines = (key: 'tags' | 'aliases', values: readonly string[] | undefined): string[] | undefined => {
      if (values && values.length > 0) {
        // Values are written as they are in PageMetadata — never deduplicated or re-cased here;
        // aliases are quoted only where a plain value would be misread.
        return [`${keyFor(key)}:`, ...values.map((value) => (key === 'tags' ? `  - ${value}` : formatListItem(key, value)))];
      }

      return order?.includes(key) ? [`${keyFor(key)}: []`] : undefined;
    };
    // Created / Last edited are declared by their key alone (ADR-058): written as `true` when the file has the key
    // (the recorded entry order), never with a date — their values come from the file's own times (ADR-057).
    for (const key of ['created', 'modified'] as const) {
      if (order?.includes(key)) {
        owned.set(key, [`${keyFor(key)}: true`]);
      }
    }
    const tagLines = listLines('tags', page.metadata.tags);
    const aliasLines = listLines('aliases', page.metadata.aliases);

    if (tagLines) owned.set('tags', tagLines);
    if (aliasLines) owned.set('aliases', aliasLines);

    // Frontmatter Clutter doesn't own (custom keys, the `properties` configuration) — written
    // back verbatim, whole entries, so a save never deletes it. The serializer still never
    // invents or reformats any of it.
    const { preamble, blocks } = splitEntryBlocks(page.metadata.unownedFrontmatter ?? []);

    if (!order) {
      // Not read from a file (a new page): the default order — owned keys, then everything else.
      for (const key of OWNED_WRITE_ORDER) {
        lines.push(...(owned.get(key) ?? []));
      }
      lines.push(...preamble, ...blocks.flatMap((block) => block.lines));
      lines.push('---');

      return lines.join('\n');
    }

    // Read from a file: every entry stays where the file had it (the recorded entry order). What the
    // order doesn't mention — an entry Clutter just added — follows the last entry.
    const out: string[] = [];
    const usedBlocks = new Set<number>();
    let preambleWritten = preamble.length === 0;
    const emitBlock = (index: number) => {
      usedBlocks.add(index);

      if (!preambleWritten) {
        out.push(...preamble);
        preambleWritten = true;
      }

      out.push(...blocks[index]!.lines);
    };

    for (const token of order) {
      const ownedLines = owned.get(token);
      const blockIndex = blocks.findIndex((block, index) => block.key === token && !usedBlocks.has(index));

      if (ownedLines) {
        out.push(...ownedLines);
        owned.delete(token);
      } else if (blockIndex !== -1 && !OWNED_FRONTMATTER_KEYS.has(token)) {
        emitBlock(blockIndex);
      }
    }

    const leftovers: string[] = [];

    for (const key of OWNED_WRITE_ORDER) {
      leftovers.push(...(owned.get(key) ?? []));
    }
    blocks.forEach((block, index) => {
      if (!usedBlocks.has(index)) {
        usedBlocks.add(index);
        leftovers.push(...(preambleWritten ? [] : preamble), ...block.lines);
        preambleWritten = true;
      }
    });

    out.push(...leftovers);

    lines.push(...out);

    lines.push('---');

    return lines.join('\n');
  }

  /**
   * Serializes a complete Markdown document consisting of YAML frontmatter
   * followed by the Markdown body.
   *
   * This is the canonical representation written to disk.
   */
  serializeDocument(page: Page, markdown: string): string {
    return `${this.serializePage(page)}\n${markdown}`;
  }

  /**
   * Serializes only defined values from the provided folder, mirroring
   * serializePage's shape and field-ordering determinism — a folder's
   * `.folder.md` is a persisted-identity file, not a page, but the same
   * "id is authoritative, everything else optional and defaulted by
   * FolderBuilder when absent" contract applies (see FolderCreator's own
   * use of the plain `serialize()` for a freshly created folder's minimal
   * `{ id }` frontmatter — this is the same serialization path extended to
   * a full Folder so an existing folder's other metadata survives a
   * repair write, not a parallel implementation of it).
   */
  serializeFolder(folder: Folder): string {
    const lines = ['---'];

    const entries: [string, any][] = [
      ['id', folder.id],
      ['icon', folder.metadata.icon],
      ['iconImage', folder.metadata.iconImage],
      ['favorite', folder.metadata.favorite],
      ['description', folder.metadata.description],
      ['cover', folder.metadata.cover],
      ['coverCredit', formatCoverCredit(folder.metadata.coverCredit)],
      // See serializePage's identical `|| undefined` for coverHidden.
      ['coverHidden', folder.metadata.coverHidden || undefined],
      // See serializePage's identical default-omission for coverLayout.
      [
        'coverLayout',
        folder.metadata.coverLayout === 'side' ? undefined : folder.metadata.coverLayout,
      ],
      // See serializePage's identical omit-on-default for the position pair.
      [
        'coverPositionAbove',
        folder.metadata.coverPositionAbove === 50 ? undefined : folder.metadata.coverPositionAbove,
      ],
      [
        'coverPositionSide',
        folder.metadata.coverPositionSide === 50 ? undefined : folder.metadata.coverPositionSide,
      ],
      ['defaultTemplateId', folder.metadata.defaultTemplateId],
      ['status', folder.metadata.status],
      ['archivedAt', folder.metadata.archivedAt],
      ['originalPath', folder.metadata.originalPath],
      ['originalParentId', folder.metadata.originalParentId],
    ];

    for (const [key, value] of entries) {
      if (value !== undefined && value !== null) {
        lines.push(`${key}: ${key === 'iconImage' && typeof value === 'string' ? quoteFrontmatterString(value) : value}`);
      }
    }

    lines.push('---');

    return lines.join('\n');
  }

  /**
   * Serializes a folder's `.folder.md` document — frontmatter only, no
   * Markdown body (a folder has none), mirroring FolderCreator.buildContent's
   * exact trailing-newline convention so a repaired file is
   * indistinguishable in shape from one Clutter created outright.
   */
  serializeFolderDocument(folder: Folder): string {
    return `${this.serializeFolder(folder)}\n`;
  }
}
