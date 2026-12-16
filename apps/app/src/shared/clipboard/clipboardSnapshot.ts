/** Capture one clipboard event at the platform boundary. No editor state,
 * persistence or dispatch. Files remain references until a target accepts
 * them. Single-line/native controls need not read rich payloads. */
export const CLUTTER_TABLE_MIME = 'application/x-clutter-table';
export interface ClipboardSnapshot {
  readonly text: string;
  readonly html: string;
  readonly internalTable: string;
  readonly uriList: string;
  readonly files: readonly File[];
  readonly types: readonly string[];
  getData(type: string): string;
}
export function captureClipboard(data: Pick<DataTransfer, 'getData'> & Partial<Pick<DataTransfer, 'files' | 'types'>>): ClipboardSnapshot {
  const text = data.getData('text/plain');
  const html = data.getData('text/html');
  const internalTable = data.getData(CLUTTER_TABLE_MIME);
  const uriList = data.getData('text/uri-list');
  const files = Object.freeze(Array.from(data.files ?? []));
  const types = Object.freeze(Array.from(data.types ?? []));
  return Object.freeze({
    text, html, internalTable, uriList, files, types,
    getData(type: string): string {
      switch (type) {
        case 'text/plain': return text;
        case 'text/html': return html;
        case CLUTTER_TABLE_MIME: return internalTable;
        case 'text/uri-list': return uriList;
        default: return '';
      }
    },
  });
}
