import { IdGenerator } from '../../shared/identity/IdGenerator';
import { PageFactory } from './PageFactory';
import type { PageFrontmatter } from '../../vault/ingest/frontmatter/PageFrontmatter';

export class PageCreator {
  public constructor(
    private readonly idGenerator: IdGenerator,
    private readonly pageFactory: PageFactory
  ) {}

  /**
   * Mints an id without building content — for a draft (ADR-017), the id
   * is needed at open time, before there is any content to build a
   * document from yet.
   */
  public generateId(): string {
    return this.idGenerator.generate();
  }

  /**
   * Builds a document for an already-known id — paired with generateId()
   * because every caller needs the id before content can be built (ADR-017:
   * a draft is opened, and shown, with its id well before it has any
   * content), and reused when a draft is persisted for the first time and
   * must keep the id it was opened with rather than minting a new one.
   *
   * `metadata` carries a draft's editable-metadata patch (description,
   * icon, cover, favorite, tags) when the first persistent change that
   * promotes the draft was a metadata edit rather than a title/body one —
   * kept typed purely in terms of PageFrontmatter (already this class's
   * vocabulary) rather than importing PageOperations' EditablePageMetadata,
   * so this stays a self-contained builder, not coupled back to its own
   * caller's type.
   */
  public buildContent(
    id: string,
    type: PageFrontmatter['type'],
    body = '',
    metadata?: Partial<
      Pick<
        PageFrontmatter,
        | 'description'
        | 'icon'
        | 'iconImage'
        | 'cover'
        | 'coverCredit'
        | 'coverHidden'
        | 'coverLayout'
        | 'coverPositionAbove'
        | 'coverPositionSide'
        | 'favorite'
        | 'tags'
        | 'aliases'
        | 'unownedLines'
      >
    >
  ): string {
    return this.pageFactory.create(
      {
        id,
        type,
        // No `created` / `modified`: a note declares a date property only when one is explicitly
        // added (ADR-058) — creating or persisting a note never lists either.
        ...metadata,
      },
      body
    );
  }
}
