import { isTaskInboxPath } from '@core/vault/initialize/ReservedResources';
import type { Heading } from '@core/vault/models/analysis/Heading';
import type { BlockReference } from '@core/vault/models/analysis/BlockReference';
import type { Page } from '@core/vault/models/Page';
import { findFirstHeadingOccurrence } from '@core/vault/ingest/extractors/headingSemantics';

export class PageIndex {
  private readonly pagesByPath = new Map<string, Page>();
  private readonly pagesById = new Map<string, Page>();
  private readonly pagesByAlias = new Map<string, Page[]>();
  private readonly pages: readonly Page[];
  private readonly sourceOrderById = new Map<string, number>();

  constructor(
    pages: Iterable<Page>,
    // The vault's root path: what a vault-relative link target is resolved against.
    private readonly root?: string
  ) {
    const pageList = Array.from(pages);
    // Source order includes the managed Task Inbox, which cannot be a target.
    pageList.forEach((page, index) => {
      if (!this.sourceOrderById.has(page.id)) this.sourceOrderById.set(page.id, index);
    });
    this.pages = pageList.filter((page) => root === undefined || !isTaskInboxPath(root, page.path));

    for (const page of this.pages) {
      this.pagesByPath.set(page.path, page);
      // Preserve the former Array.find first-match semantics, even for malformed duplicate ids.
      if (!this.pagesById.has(page.id)) this.pagesById.set(page.id, page);

      for (const alias of page.analysis.aliases) {
        const pagesWithAlias = this.pagesByAlias.get(alias.value);

        if (pagesWithAlias) {
          pagesWithAlias.push(page);
        } else {
          this.pagesByAlias.set(alias.value, [page]);
        }
      }
    }
  }

  findByPath(path: string): Page | undefined {
    return this.pagesByPath.get(path);
  }

  /**
   * A link target as the editor writes it: vault-relative, no extension
   * ("Projects/Alpha"). The same composition `createWikiLinkResolver` uses to
   * look it up, so a link resolves to the same page here as it does on click.
   */
  findByVaultPath(target: string): Page | undefined {
    return this.root === undefined
      ? undefined
      : this.pagesByPath.get(`${this.root}/${target}.md`);
  }

  findByAlias(alias: string): readonly Page[] {
    return this.pagesByAlias.get(alias) ?? [];
  }

  findHeading(pageId: string, heading: string): Heading | undefined {
    const page = this.pagesById.get(pageId);
    if (!page) {
      return undefined;
    }
    // ADR-032: delegates to the shared matching rule (exact text, first
    // match in document order) rather than reimplementing it here.
    return findFirstHeadingOccurrence(page.analysis.headings, heading);
  }

  findBlockReference(
    pageId: string,
    blockReference: string
  ): BlockReference | undefined {
    const page = this.pagesById.get(pageId);
    return page?.analysis.blockReferences.find(
      (item) => item.id === blockReference
    );
  }

  sourceOrder(pageId: string): number {
    return this.sourceOrderById.get(pageId) ?? Number.MAX_SAFE_INTEGER;
  }

  all(): readonly Page[] {
    return this.pages;
  }
}
