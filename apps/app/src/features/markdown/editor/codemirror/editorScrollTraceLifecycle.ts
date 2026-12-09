/** Passive local diagnostics: per-view ephemeral DOM identities. No
 * layout reads, source text, URLs, or DOM mutations. A replacement and a
 * detach/reinsert of the same node are distinguishable. */
const ROOT_WIDGET = '.cm-media-block[data-block-range-from][data-block-range-to], .cm-table-widget[data-table-from]';
const TRACKED = ROOT_WIDGET + ', .cm-image-button, img.tok-image, .cm-note-embed__content, .cm-editor, .cm-widgetBuffer, .cm-line';
const MAX_WIDGETS = 32;
const MAX_MUTATIONS = 32;

export class EditorScrollTraceLifecycle {
  private readonly ids = new WeakMap<Node, number>();
  private nextId = 0;

  constructor(private readonly root: HTMLElement, private readonly content: HTMLElement) {}

  id(node: Node | null | undefined): number | null {
    if (!node) return null;
    let id = this.ids.get(node);
    if (id === undefined) this.ids.set(node, id = ++this.nextId);
    return id;
  }

  private owned(element: Element): boolean {
    return element.closest('.cm-editor') === this.root;
  }

  snapshot() {
    const roots = Array.from(this.content.querySelectorAll<HTMLElement>(ROOT_WIDGET))
      .filter(element => this.owned(element));
    return {
      count: roots.length,
      widgets: roots.slice(0, MAX_WIDGETS).map(widget => {
        // Do not mistake an image inside a nested note for its root image.
        const button = widget.matches('.cm-image-container') ? widget.querySelector('.cm-image-button') : null;
        const image = button?.querySelector('img.tok-image') ?? null;
        const nested = widget.matches('.cm-note-embed')
          ? widget.querySelector('.cm-note-embed__content .cm-editor') : null;
        const line = widget.closest('.cm-line');
        return {
          source: [widget.dataset.blockRangeFrom ?? widget.dataset.tableFrom ?? null,
            widget.dataset.blockRangeTo ?? widget.dataset.tableTo ?? null],
          kind: widget.matches('.cm-image-container') ? 'image' :
            widget.matches('.cm-note-embed') ? 'note' :
            widget.matches('.cm-pdf-embed-container') ? 'pdf' :
            widget.matches('.cm-table-widget') ? 'table' : 'media',
          widget: this.id(widget), line: this.id(line),
          activeLine: line?.classList.contains('cm-activeLine') ?? false,
          button: this.id(button), image: this.id(image),
          imageComplete: image instanceof HTMLImageElement ? image.complete : undefined,
          nested: this.id(nested),
          previous: this.id(widget.previousSibling), next: this.id(widget.nextSibling),
        };
      }),
    };
  }

  private describe(node: Node) {
    if (!(node instanceof Element)) return null;
    const tracked = [node, ...Array.from(node.querySelectorAll(TRACKED))].filter(el => el.matches(TRACKED));
    return tracked.slice(0, 16).map(el => ({
      id: this.id(el),
      kind: el.matches(ROOT_WIDGET) ? 'widget' : el.matches('.cm-image-button') ? 'image-button' :
        el.matches('img.tok-image') ? 'image' : el.matches('.cm-widgetBuffer') ? 'buffer' :
        el.matches('.cm-editor') ? 'editor' : el.matches('.cm-line') ? 'line' : 'note-content',
      connected: el.isConnected,
    }));
  }

  /** MutationObserver records preserve removed node identities even after
   * the node loses its root ancestry. Attribute/characterData changes
   * are deliberately excluded (selection tint is not DOM replacement). */
  mutations(records: readonly MutationRecord[]) {
    const result = [];
    let omitted = 0;
    for (const record of records) {
      if (record.type !== 'childList') continue;
      const added = Array.from(record.addedNodes).flatMap(node => this.describe(node) ?? []);
      const removed = Array.from(record.removedNodes).flatMap(node => this.describe(node) ?? []);
      if (!added.length && !removed.length) continue;
      if (result.length >= MAX_MUTATIONS) { omitted++; continue; }
      result.push({ target: this.id(record.target),
        added: added.slice(0, 16), removed: removed.slice(0, 16),
        addedCount: added.length, removedCount: removed.length });
    }
    return { records: result, omitted };
  }
}
