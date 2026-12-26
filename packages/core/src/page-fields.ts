import { Fault, stable, parseAssetLinks, parseExternalPageCover, type Json, type PageCover, type PageSummary, type PageSnapshot } from './contracts.ts';
type Fields = {
  get: (key: string) => unknown;
  entries: () => IterableIterator<[string, unknown]>;
};
type Document = { getMap: (name: string) => Fields };
/** Read-only display projection. The structured title node is the sole editable fact. */
export function plainTitle(content: Json): string {
  const doc = content as {
    content?: {
      type?: string;
      content?: {
        type?: string;
        text?: string;
        attrs?: { label?: string; value?: string };
      }[];
    }[];
  };
  return (doc.content?.[0]?.content ?? [])
    .map((n) =>
      n.type === 'text'
        ? (n.text ?? '')
        : n.type === 'note_reference'
          ? '@' + (n.attrs?.label ?? '')
          : n.type === 'date'
            ? (n.attrs?.value ?? '')
            : ''
    )
    .join('');
}
/** Daily Notes have no stored title content. Once created, even the title node
 * identity is immutable. Compare canonical engine projections, not display text. */
export function assertDailyNoteTitle(content: Json, previous?: Json): void {
  const title = (content as { content: { content?: Json[] }[] }).content[0];
  if (previous === undefined ? Boolean(title.content?.length) :
      stable(title) !== stable((previous as { content: Json[] }).content[0]))
    throw new Fault('DAILY_NOTE_TITLE_READ_ONLY');
}

export function pageFields(
  doc: Document,
  readContent: (fragment: unknown) => Json
) {
  const record = doc.getMap('page'),
    content = readContent(record.get('content'));
  return {
    title: plainTitle(content),
    content,
    properties: Object.fromEntries(
      (record.get('properties') as Fields).entries()
    ),
    links: Object.fromEntries(doc.getMap('links').entries()),
  };
}

/** The external reference and the existing cover attachment share one display
 * projection in both codecs. Older roots may contain both; keep their explicit
 * external cover visible until a subsequent cover change replaces it. */
export function pageCoverField(external: unknown, links: unknown): PageCover | undefined {
  if (external !== undefined) return parseExternalPageCover(external);
  const cover = Object.entries(parseAssetLinks(links)).find(([, link]) => link.role === 'cover');
  return cover && { provider: 'asset', attachmentId: cover[0], hash: cover[1].hash };
}

/** One revision-tagged summary from the fields and identity of the same accepted root. */
export function projectPageSummary(
  root: Pick<PageSnapshot, 'pageId' | 'kind' | 'head' | 'sequence'>,
  fields: Pick<PageSnapshot, 'title' | 'task' | 'cover'>
): PageSummary {
  const { pageId, kind, head, sequence } = root;
  const { title, task, cover } = fields;
  return { pageId, kind, head, sequence, title,
    ...(task ? { pageEnabled: task.pageEnabled } : {}), ...(cover ? { cover } : {}) };
}

/** Rename the canonical structured title. Never flatten rich inline content. */
export function renamePageContent(content: Json, title: string): Json {
  const value = structuredClone(content) as { content: { type: string; attrs: Record<string, Json>; content?: { type: string; text?: string; marks?: unknown[] }[] }[] };
  const first = value.content[0];
  if (!first || first.type !== 'title') throw new Fault('INVALID_CONTENT');
  if (plainTitle(content) === title) return content;
  if (first.content?.some(node => node.type !== 'text' || node.marks?.length)) throw new Fault('RICH_TITLE');
  value.content[0] = { ...first, content: title ? [{ type: 'text', text: title }] : [] };
  return value as Json;
}
