// @vitest-environment jsdom
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atVisualLineEdge, captureCaretHandoff, landCaretHandoff } from './caretHandoff';

const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); vi.restoreAllMocks(); });
function mount(doc: string, left = 100) {
  const view = new EditorView({ state: EditorState.create({ doc, extensions: [EditorView.lineWrapping] }), parent: document.body });
  views.push(view);
  vi.spyOn(view.contentDOM, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, 0, 300, 100));
  return view;
}

describe('cross-editor caret handoff', () => {
  it('captures native visual coordinates, not source character counts', () => {
    const view = mount('a very long source line', 100);
    view.dispatch({ selection: { anchor: 3 } });
    vi.spyOn(view, 'coordsAtPos').mockReturnValue({ left: 127, right: 127, top: 0, bottom: 20 });
    expect(captureCaretHandoff(view, 'down')).toEqual({ direction: 'down', goalColumn: 27 });
  });
  it('retains the native goal through a short or empty line', () => {
    const view = mount('');
    view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(0, 1, undefined, 90)]) });
    expect(captureCaretHandoff(view, 'up')).toEqual({ direction: 'up', goalColumn: 90 });
  });
  it('uses the first visual line on Down and last on Up, preserving native association and goal', () => {
    const view = mount('wrapped destination', 220);
    const line = view.state.doc.line(1);
    const coords = vi.spyOn(view, 'coordsAtPos').mockImplementation(pos =>
      ({ left: 220, right: 220, top: pos === 0 ? 10 : 50, bottom: pos === 0 ? 30 : 70 }));
    const hit = vi.spyOn(view, 'posAndSideAtCoords').mockReturnValue({ pos: 4, assoc: -1 });
    const down = landCaretHandoff(view, line, { direction: 'down', goalColumn: 35 }, 0);
    expect(coords).toHaveBeenCalledWith(0, 1);
    expect(hit).toHaveBeenLastCalledWith({ x: 255, y: 20 }, false);
    expect(down.head).toBe(4);
    expect(down.assoc).toBe(-1);
    expect(down.goalColumn).toBe(35);
    hit.mockReturnValue({ pos: line.to, assoc: -1 });
    const up = landCaretHandoff(view, line, { direction: 'up', goalColumn: 35 }, 0);
    expect(coords).toHaveBeenCalledWith(line.to, -1);
    expect(hit).toHaveBeenLastCalledWith({ x: 255, y: 60 }, false);
    expect(up.head).toBe(line.to);
    expect(up.goalColumn).toBe(35);
  });
  it('does not special-case an empty destination or reset its goal', () => {
    const view = mount('');
    vi.spyOn(view, 'coordsAtPos').mockReturnValue({ left: 100, right: 100, top: 0, bottom: 20 });
    vi.spyOn(view, 'posAndSideAtCoords').mockReturnValue({ pos: 0, assoc: 1 });
    const cursor = landCaretHandoff(view, view.state.doc.line(1), { direction: 'up', goalColumn: 90 }, 0);
    expect(cursor.head).toBe(0);
    expect(cursor.goalColumn).toBe(90);
  });
  it('does not allow an approximate hit to land on adjacent source', () => {
    const view = mount('Before\nText\nAfter');
    const line = view.state.doc.line(2);
    vi.spyOn(view, 'coordsAtPos').mockReturnValue({ left: 100, right: 100, top: 20, bottom: 40 });
    vi.spyOn(view, 'posAndSideAtCoords').mockReturnValue({ pos: 0, assoc: 1 });
    const cursor = landCaretHandoff(view, line, { direction: 'down', goalColumn: 70 }, line.from);
    expect(cursor.head).toBe(line.from);
    expect(cursor.goalColumn).toBe(70);
  });
  it('horizontal entry keeps directional source boundaries', () => {
    const view = mount('text');
    const line = view.state.doc.line(1);
    expect(landCaretHandoff(view, line, { direction: 'left' }, 0).head).toBe(line.to);
    expect(landCaretHandoff(view, line, { direction: 'right' }, line.to).head).toBe(line.from);
  });
  it('uses the actual visual row even when the horizontal boundary hit misses the source end', () => {
    const view = mount('# **Remaining work**');
    const line = view.state.doc.line(1);
    view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(line.from, -1)]) });
    const coords = vi.spyOn(view, 'coordsAtPos').mockImplementation((pos, side) =>
      pos === line.from && side === -1
        ? { left: 100, right: 100, top: 0, bottom: 18 }
        : { left: 100, right: 100, top: 40, bottom: 64 });
    const move = vi.spyOn(view, 'moveToLineBoundary').mockReturnValue(EditorSelection.cursor(6));
    expect(atVisualLineEdge(view, 'down', line)).toBe(true);
    expect(coords).toHaveBeenCalledWith(line.from, 1);
    expect(coords).toHaveBeenCalledWith(line.to, -1);
    expect(move).not.toHaveBeenCalled();
  });

  it('preserves a wrapped line in both directions using vertical coordinates', () => {
    const view = mount('first visual row second visual row');
    const line = view.state.doc.line(1);
    vi.spyOn(view, 'coordsAtPos').mockImplementation(pos => ({
      left: 100, right: 100, top: pos < 17 ? 10 : 40, bottom: pos < 17 ? 30 : 60,
    }));
    view.dispatch({ selection: { anchor: 0 } });
    expect(atVisualLineEdge(view, 'up', line)).toBe(true);
    expect(atVisualLineEdge(view, 'down', line)).toBe(false);
    view.dispatch({ selection: { anchor: line.to } });
    expect(atVisualLineEdge(view, 'up', line)).toBe(false);
    expect(atVisualLineEdge(view, 'down', line)).toBe(true);
  });

  it('retains the native boundary fallback when caret geometry is unavailable', () => {
    const view = mount('wrapped source');
    const line = view.state.doc.line(1);
    vi.spyOn(view, 'coordsAtPos').mockReturnValue(null);
    const move = vi.spyOn(view, 'moveToLineBoundary').mockReturnValue(EditorSelection.cursor(6));
    expect(atVisualLineEdge(view, 'down', line)).toBe(false);
    move.mockReturnValue(EditorSelection.cursor(line.to));
    expect(atVisualLineEdge(view, 'down', line)).toBe(true);
    move.mockReturnValue(EditorSelection.cursor(4));
    expect(atVisualLineEdge(view, 'up', line)).toBe(false);
    move.mockReturnValue(EditorSelection.cursor(line.from));
    expect(atVisualLineEdge(view, 'up', line)).toBe(true);
  });
});
