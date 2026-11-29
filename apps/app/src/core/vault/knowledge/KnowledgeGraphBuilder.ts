import { LinkResolver } from './LinkResolver';
import type { ResolvedLink } from './LinkResolver';
import { PageIndex } from './PageIndex';
import type { NonPageLinkTargetSource } from './nonPageLinkTarget';
import { KnowledgeGraph } from '../models';
import type { Page } from '../models/';
import type { EmbedOccurrence, LinkOccurrence } from '../models';
import type { GraphEdge } from '../models/';

/**
 * Builds the derived KnowledgeGraph from resolved page relationships.
 *
 * Responsibilities:
 * - Resolve page links and embeds.
 * - Produce graph edges.
 * - Construct the immutable KnowledgeGraph.
 *
 * Does NOT:
 * - Parse markdown.
 * - Modify Pages.
 * - Persist graph data.
 */
export class KnowledgeGraphBuilder {
  private readonly linkResolver = new LinkResolver();
  build(
    pages: Iterable<Page>,
    links: Iterable<LinkOccurrence>,
    embeds: Iterable<EmbedOccurrence> = [],
    // The vault's root path, so a vault-relative target ("Projects/Alpha") resolves to its page.
    root?: string,
    // Where a `[[link]]`'s folder / asset target is looked up (see LinkResolver). Links only: an embed's
    // resolution is unchanged.
    nonPageTargets?: NonPageLinkTargetSource
  ): KnowledgeGraph {
    const pageList = Array.from(pages);
    const pageIndex = new PageIndex(pageList, root);
    const relationships = this.resolveRelationships(links, embeds, pageIndex, nonPageTargets);
    return new KnowledgeGraph(relationships.edges, relationships.candidates, pageIndex);
  }

  /** Resolve one replacement source with the same immutable durable target index. */
  resolveCandidates(
    links: Iterable<LinkOccurrence>,
    embeds: Iterable<EmbedOccurrence>,
    pageIndex: PageIndex
  ): readonly GraphEdge[] {
    return this.resolveRelationships(links, embeds, pageIndex).candidates;
  }

  private resolveRelationships(
    links: Iterable<LinkOccurrence>,
    embeds: Iterable<EmbedOccurrence>,
    pageIndex: PageIndex,
    nonPageTargets?: NonPageLinkTargetSource
  ): { edges: readonly GraphEdge[]; candidates: readonly GraphEdge[] } {
    const edges: GraphEdge[] = [];
    const candidates: GraphEdge[] = [];
    let hasFragments = false;

    const append = (resolved: readonly ResolvedLink[], kind: GraphEdge['kind']) => {
      for (const link of resolved) {
        if (link.targetPageId === undefined) continue;
        const edge: GraphEdge = {
          sourcePageId: link.sourcePageId,
          targetPageId: link.targetPageId,
          kind,
          startOffset: link.startOffset,
          endOffset: link.endOffset,
        };
        if (link.status === 'resolved') edges.push(edge);
        if (link.heading || link.blockReference) {
          hasFragments = true;
          candidates.push({
            ...edge,
            ...(link.heading ? { heading: link.heading } : {}),
            ...(link.blockReference ? { blockReference: link.blockReference } : {}),
          });
        } else if (link.status === 'resolved') {
          // Ordinary relationships share their durable edge object.
          candidates.push(edge);
        }
      }
    };

    append(this.linkResolver.resolve(links, pageIndex, nonPageTargets), 'link');
    append(this.linkResolver.resolve(embeds, pageIndex), 'embed');
    return { edges, candidates: hasFragments ? candidates : edges };
  }
}
