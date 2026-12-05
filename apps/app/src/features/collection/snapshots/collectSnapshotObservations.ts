import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { scanWikiLink } from '@core/vault/ingest/grammar/wikiLinkScanner';
import { wikiLinkSourceContextForNode } from '@core/vault/ingest/grammar/wikiLinkSyntax';
import { scanEmbed } from '@core/vault/ingest/grammar/embedScanner';
import { scanTag } from '@core/vault/ingest/tag/tagScanner';
import { scanImage } from '@features/markdown/editor/codemirror/image/imageScanner';
import { classifyEmbedTargetExtension } from '@features/markdown/editor/codemirror/embed/embedTargetKind';
import { checkNoteEmbedAncestry, DEFAULT_MAX_EMBED_DEPTH, type NoteEmbedAncestry } from '@features/markdown/editor/codemirror/embed/noteEmbedAncestry';
import { projectableTableSnapshot } from '@features/markdown/editor/codemirror/table-engine/tableModel';
import type { SnapshotResolvers } from './SnapshotRenderSurface';
import type { SnapshotRenderJob } from './SnapshotRenderJob';

type ObservationKey = 'wikiLinks' | 'tags' | 'embedImages' | 'embedPdfs' | 'pageEmbeds' | 'images';
type Observation<K extends ObservationKey> = SnapshotRenderJob[K][number];
type ObservationArgs<K extends ObservationKey> = Observation<K>[0];
type ObservationValue<K extends ObservationKey> = Observation<K>[1];
type Observations = Pick<SnapshotRenderJob, ObservationKey>;

const MAX_SOURCE_CHARS = 512_000;
const MAX_OBSERVATIONS = 2_048;
const MAX_BODIES = 128;

/** Reads existing semantic results, including missing/ambiguous targets.
 * This module has no access to Space data except the injected resolvers.
 * The shared grammar and table model locate possible resolver calls, not
 * a new Markdown parser. Hidden renderer rejects any missing observation.
 */
export function collectSnapshotObservations(
  pageId: string, markdown: string, resolvers: SnapshotResolvers,
): { readonly observations: Observations; readonly matchesCurrent: () => boolean } {
  const wiki = resolvers.resolveWikiLink();
  const tag = resolvers.resolveTag();
  const embedImage = resolvers.resolveEmbedImage();
  const embedPdf = resolvers.resolveEmbedPdf();
  const pageEmbed = resolvers.resolvePageEmbed?.();
  const image = resolvers.resolveImageSrc();
  if (!wiki || !tag || !embedImage || !embedPdf || !pageEmbed || !image) {
    throw new Error('Snapshot requires existing semantic resolvers');
  }

  let count = 0;
  let chars = 0;
  let bodies = 0;
  const checks: (() => boolean)[] = [];

  function recorder<K extends ObservationKey>(resolve: (...args: ObservationArgs<K>) => ObservationValue<K>) {
    const values = new Map<string, Observation<K>>();
    function observe(...args: ObservationArgs<K>): ObservationValue<K> {
      const key = JSON.stringify(args);
      const previous = values.get(key);
      if (previous) return previous[1];
      if (++count > MAX_OBSERVATIONS) throw new Error('Snapshot observation budget exceeded');
      // Resolver data is JSON transport; strip activation at the caller.
      // Freeze an independent value so a mutable resolver result cannot
      // retroactively change the evidence used to compute a fingerprint.
      const encoded = JSON.stringify(resolve(...args));
      const value = JSON.parse(encoded) as ObservationValue<K>;
      values.set(key, [args, value] as Observation<K>);
      checks.push(() => JSON.stringify(resolve(...args)) === encoded);
      return value;
    }
    return { observe, entries: () => [...values.values()] };
  }

  const w = recorder<'wikiLinks'>((...args) => {
    const { activate: _activate, ...value } = wiki(...args);
    return value;
  });
  const t = recorder<'tags'>((...args) => {
    const { activate: _activate, ...value } = tag(...args);
    return value;
  });
  const ei = recorder<'embedImages'>(embedImage);
  const ep = recorder<'embedPdfs'>(embedPdf);
  const pe = recorder<'pageEmbeds'>(pageEmbed);
  const im = recorder<'images'>(image);

  function visit(text: string, ancestry: NoteEmbedAncestry, tableCell = false): void {
    chars += text.length;
    if (chars > MAX_SOURCE_CHARS || ++bodies > MAX_BODIES) {
      throw new Error('Snapshot source traversal budget exceeded');
    }
    sharedMarkdownParser.parse(text).iterate({
      enter(node) {
        if (node.name === 'Table' && !tableCell) {
          const table = projectableTableSnapshot(text, node.node);
          if (table) {
            // Inactive cells parse their own trimmed Markdown through
            // paintInlineMarkdown; use that existing model's exact text.
            for (const row of [table.model.header, ...table.model.rows]) {
              for (const cell of row) if (cell) visit(cell, ancestry, true);
            }
            return false;
          }
        }
        const raw = text.slice(node.from, node.to);
        switch (node.name) {
          case 'WikiLink': {
            const match = scanWikiLink(raw, 0, tableCell ? 'table' : wikiLinkSourceContextForNode(node.node));
            if (match?.path.trim()) w.observe(match.path, match.alias);
            return false;
          }
          case 'Tag': {
            const match = scanTag(raw, 0);
            if (match) t.observe(match.name);
            return false;
          }
          case 'Image': {
            // Static table image spans paint their alt text, not a widget.
            if (!tableCell) {
              const match = scanImage(raw);
              if (match) im.observe(match.url);
            }
            return false;
          }
          case 'Embed': {
            // Rich table projection does not enable embedAsWikiLink.
            if (tableCell) return false;
            const match = scanEmbed(raw, 0);
            if (!match?.path.trim()) return false;
            const result = ei.observe(match.path, match.alias);
            if (result.status === 'image') return false;
            const pdf = ep.observe(match.path, match.alias);
            if (pdf.status !== 'non-pdf' || result.status !== 'unresolved' ||
                classifyEmbedTargetExtension(match.path) !== 'no-extension') return false;
            const target = pe.observe(match.path);
            if (target.status === 'resolved') {
              const next = checkNoteEmbedAncestry(ancestry, target.pageId, DEFAULT_MAX_EMBED_DEPTH);
              if (next.ok) visit(target.markdown, next.ancestry);
            }
            return false;
          }
          default:
            return undefined;
        }
      },
    });
  }

  visit(markdown, { ancestryPageIds: new Set([pageId]), depth: 0 });
  return {
    observations: {
      wikiLinks: w.entries(), tags: t.entries(), embedImages: ei.entries(),
      embedPdfs: ep.entries(), pageEmbeds: pe.entries(), images: im.entries(),
    },
    matchesCurrent: () => checks.every(check => check()),
  };
}
