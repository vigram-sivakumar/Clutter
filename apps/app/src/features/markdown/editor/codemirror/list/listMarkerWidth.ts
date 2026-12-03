import type { EditorView } from '@codemirror/view';

/**
 * Shared list geometry, matching MarkdownEditor.css's token-based box model.
 * Fixed source-backed markers already include the gap. The task checkbox
 * subtracts one ordinary source space from its CSS gap, and retains that space.
 * Never probe temporary DOM margins during decoration construction: WKWebView
 * can report zero before initial layout even with a forced layout read.
 * Only variable source text needs canvas font metrics.
 */
let cachedFixedMarkerWidthPx: number | null = null;
let cachedFixedListMarkerWidthPx: number | null = null;

function readPxCustomProperty(propertyName: string, fallback: number): number {
  const computed = getComputedStyle(document.documentElement)
    .getPropertyValue(propertyName)
    .trim();
  const match = computed.match(/^([\d.]+)px$/);
  return match ? parseFloat(match[1]!) : fallback;
}

/** Width of the shared visual marker slot. */
export function getFixedMarkerWidthPx(): number {
  if (cachedFixedMarkerWidthPx === null) {
    cachedFixedMarkerWidthPx = readPxCustomProperty('--md-marker-width', 20);
  }
  return cachedFixedMarkerWidthPx;
}

/** Full fixed footprint: the visual slot plus the shared block gap. */
export function getFixedListMarkerWidthPx(): number {
  if (cachedFixedListMarkerWidthPx === null) {
    cachedFixedListMarkerWidthPx =
      getFixedMarkerWidthPx() + readPxCustomProperty('--md-marker-text-gap', 8);
  }
  return cachedFixedListMarkerWidthPx;
}

let markerFonts = new WeakMap<EditorView, string>();
let cachedMeasureContext: CanvasRenderingContext2D | null | undefined;

/**
 * Use the editor's actual typography for variable-width text, not a global
 * font cached from another editor instance. Do not cache unresolved detached
 * styles. Document body typography is fixed for a mounted view today.
 */
function readMarkerFont(view: EditorView): string {
  const cached = markerFonts.get(view);
  if (cached !== undefined) return cached;
  const style = getComputedStyle(view.contentDOM);
  const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  if (view.contentDOM.isConnected && style.fontSize && style.fontFamily) {
    markerFonts.set(view, font);
  }
  return font;
}

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedMeasureContext === undefined) {
    cachedMeasureContext = document.createElement('canvas').getContext('2d');
  }
  return cachedMeasureContext;
}

/** Measured source-backed ordered marker, with the shared slot+gap floor.
 * Proportional digits can have distinct widths even with the same digit count.
 */
export function getOrderedMarkerFootprintPx(view: EditorView, markerText: string): number {
  const floor = getFixedListMarkerWidthPx();
  const ctx = getMeasureContext();
  if (!ctx) return floor;
  ctx.font = readMarkerFont(view);
  return Math.max(floor, ctx.measureText(markerText).width);
}

/** Measure real, retained task separator characters in the document font. */
export function getTaskSeparatorWidthPx(view: EditorView, separatorText: string): number {
  if (separatorText.length === 0) return 0;
  const ctx = getMeasureContext();
  if (!ctx) return 0;
  ctx.font = readMarkerFont(view);
  return ctx.measureText(separatorText).width;
}

/** Full task footprint: slot + gap - ordinary space + retained separator.
 * With one ordinary space, the terms cancel exactly without a measurement.
 * Preserve extra source whitespace and the existing noncanonical separator model.
 */
export function getTaskMarkerFootprintPx(view: EditorView, separatorText: string): number {
  const floor = getFixedListMarkerWidthPx();
  if (separatorText === ' ') return floor;
  return floor + getTaskSeparatorWidthPx(view, separatorText) - getTaskSeparatorWidthPx(view, ' ');
}

/** Reset token and font caches for tests or explicit typography refresh. */
export function refreshListMarkerWidthCache(): void {
  cachedFixedMarkerWidthPx = null;
  cachedFixedListMarkerWidthPx = null;
  markerFonts = new WeakMap<EditorView, string>();
  cachedMeasureContext = undefined;
}

/** The widget's CSS gap compensates one ordinary retained source space. */
export function setTaskMarkerSeparatorMetric(view: EditorView, element: HTMLElement): void {
  element.style.setProperty('--task-marker-space-width', `${getTaskSeparatorWidthPx(view, ' ')}px`);
}
