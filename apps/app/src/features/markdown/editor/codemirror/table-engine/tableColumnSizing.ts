/** Fill available prose width without shrinking preferred columns or
 * exceeding the per-column cap. Surplus is shared equally among columns
 * that still have capacity. Values include cell padding and borders. */
export function allocateTableColumnWidths(
  preferred: readonly number[], available: number, min: number, max: number,
): number[] {
  const widths = preferred.map(width => Math.max(min, Math.min(max, width)));
  let remaining = Math.max(0, Math.min(available, widths.length * max) - widths.reduce((a, b) => a + b, 0));
  let flexible = widths.map((_, index) => index).filter(index => widths[index]! < max);
  while (remaining > 0.001 && flexible.length) {
    const share = remaining / flexible.length;
    for (const index of flexible) {
      const growth = Math.min(share, max - widths[index]!);
      widths[index] = widths[index]! + growth;
      remaining -= growth;
    }
    flexible = flexible.filter(index => widths[index]! < max);
  }
  return widths;
}

/** Presentation-only geometry, owned by the mounted table projection.
 * A source/presentation change measures intrinsic static content once;
 * viewport changes redistribute the same preferences without reparsing.
 * No cell editor, source transaction, persisted width or manual resize. */
export function attachTableColumnSizing(
  wrapper: HTMLElement, table: HTMLTableElement, onGeometryChange: () => void,
) {
  let measure: (() => number[]) | undefined;
  let preferred: number[] | undefined;
  let lastAvailable = -1;
  let disposed = false;
  let queued = false;

  const resize = () => {
    if (disposed || !wrapper.isConnected) return;
    const available = wrapper.getBoundingClientRect().width;
    if (available <= 0 || (!measure && lastAvailable === available)) return;
    const win = wrapper.ownerDocument.defaultView;
    if (!win) return;
    const style = win.getComputedStyle(wrapper);
    const min = parseFloat(style.getPropertyValue('--cm-table-column-min'));
    const max = parseFloat(style.getPropertyValue('--cm-table-column-max'));
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) return;
    if (measure) {
      preferred = measure();
      measure = undefined;
      lastAvailable = -1;
    }
    const cols = table.querySelectorAll<HTMLTableColElement>('col');
    if (!preferred || preferred.length !== cols.length) return;
    const tableStyle = win.getComputedStyle(table);
    const border = (parseFloat(tableStyle.borderLeftWidth) || 0) + (parseFloat(tableStyle.borderRightWidth) || 0);
    const widths = allocateTableColumnWidths(preferred, Math.max(0, available - border), min, max);
    lastAvailable = available;
    // Fixed HTML layout distributes the column boxes exactly; the table's
    // outer border is additional to those boxes. Keep the track and table equal.
    const total = `${widths.reduce((a, b) => a + b, border)}px`;
    let changed = wrapper.style.getPropertyValue('--cm-table-sized-width') !== total;
    if (changed) wrapper.style.setProperty('--cm-table-sized-width', total);
    cols.forEach((col, index) => {
      const width = `${widths[index]}px`;
      if (col.style.getPropertyValue('--cm-table-column-width') !== width) {
        col.style.setProperty('--cm-table-column-width', width);
        changed = true;
      }
    });
    // Redistribution can change cell edges without changing the table's
    // outer dimensions: ResizeObserver on the table alone is insufficient.
    if (changed) onGeometryChange();
  };
  return {
    refresh(next: () => number[]) {
      measure = next;
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        resize();
      });
    },
    resize,
    dispose() {
      disposed = true;
      measure = undefined;
      preferred = undefined;
    },
  };
}
