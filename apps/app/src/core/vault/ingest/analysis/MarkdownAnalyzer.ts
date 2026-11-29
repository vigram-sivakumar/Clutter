import type { ScannedPageAnalysis } from './ScannedPageAnalysis';
import { TagExtractor } from '../extractors/TagExtractor';
import { TaskExtractor } from '../extractors/TaskExtractor';
import { LinkExtractor } from '../extractors/LinkExtractor';
import { EmbedExtractor } from '../extractors/EmbedExtractor';
import { HeadingExtractor } from '../extractors/HeadingExtractor';
import { BlockReferenceExtractor } from '../extractors/BlockReferenceExtractor';

export class MarkdownAnalyzer {
  private readonly extractors: {
    readonly [K in keyof ScannedPageAnalysis]: { extract(content: string): ScannedPageAnalysis[K] };
  } = {
    tags: new TagExtractor(),
    tasks: new TaskExtractor(),
    links: new LinkExtractor(),
    embeds: new EmbedExtractor(),
    headings: new HeadingExtractor(),
    blockReferences: new BlockReferenceExtractor(),
  };

  /** The same recognition path for full ingest and a lazy current-body read. */
  scan<K extends keyof ScannedPageAnalysis>(kind: K, content: string): ScannedPageAnalysis[K] {
    return this.extractors[kind].extract(content);
  }

  // Produces semantic analysis for a single page.
  //
  // Analysis is intentionally page-local and performs no vault-wide
  // interpretation such as reference resolution.
  analyze(content: string): ScannedPageAnalysis {
    return {
      tasks: this.scan('tasks', content),
      tags: this.scan('tags', content),
      links: this.scan('links', content),
      embeds: this.scan('embeds', content),
      headings: this.scan('headings', content),
      blockReferences: this.scan('blockReferences', content),
    };
  }
}
