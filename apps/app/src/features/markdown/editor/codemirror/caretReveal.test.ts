// @vitest-environment jsdom
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockEntryReveal, directionalRevealDelta, nearestRevealDelta, nestedCaretReveal, rootCaretReveal, usableRevealBounds, revealSelectedCell, selectedCellRevealDelta } from './caretReveal';

const safe = { start: 100, end: 700 };
describe('directional block reveal contract', () => {
  it('aligns the far top edge of a fitting block on upward entry', () => {
    expect(directionalRevealDelta(safe, { start: 20, end: 420 }, { start: 380, end: 404 }, 'backward')).toBe(-80);
  });
  it('aligns the far bottom edge of a fitting block on downward entry', () => {
    expect(directionalRevealDelta(safe, { start: 450, end: 850 }, { start: 470, end: 494 }, 'forward')).toBe(150);
  });
  it('aligns the bottom of an oversized block on upward entry', () => {
    expect(directionalRevealDelta(safe, { start: -300, end: 850 }, { start: 800, end: 824 }, 'backward')).toBe(150);
  });
  it('aligns the top of an oversized block on downward entry', () => {
    expect(directionalRevealDelta(safe, { start: 200, end: 1200 }, { start: 220, end: 244 }, 'forward')).toBe(100);
  });
  it.each(['forward', 'backward'] as const)('does not move a fully visible fitting block (%s)', direction => {
    expect(directionalRevealDelta(safe, { start: 150, end: 600 }, { start: 200, end: 224 }, direction)).toBe(0);
  });
  it('does not move an oversized block already aligned at its entering edge', () => {
    expect(directionalRevealDelta(safe, { start: 100, end: 1200 }, { start: 120, end: 144 }, 'forward')).toBe(0);
    expect(directionalRevealDelta(safe, { start: -400, end: 700 }, { start: 650, end: 674 }, 'backward')).toBe(0);
  });
  it('keeps the actual caret visible in an unusually tall entry cell', () => {
    expect(directionalRevealDelta(safe, { start: -300, end: 850 }, { start: -100, end: -76 }, 'backward')).toBe(-200);
  });
  it('uses the root clearance and caps only against the actual viewport', () => {
    expect(usableRevealBounds({ start: 0, end: 800 }, 108, 24)).toEqual({ start: 108, end: 692 });
    expect(usableRevealBounds({ start: 0, end: 100 }, 108, 24)).toEqual({ start: 38, end: 62 });
  });
  it('reveals an ordinary caret by the nearest edge, not the block', () => {
    expect(nearestRevealDelta(safe, { start: 80, end: 104 })).toBe(-20);
    expect(nearestRevealDelta(safe, { start: 690, end: 714 })).toBe(14);
    expect(nearestRevealDelta(safe, { start: 300, end: 324 })).toBe(0);
  });
});

const views: EditorView[] = [];
const fixtures: HTMLElement[] = [];
afterEach(() => {
  for (const view of views.splice(0).reverse()) view.destroy();
  for (const fixture of fixtures.splice(0)) fixture.remove();
  vi.restoreAllMocks();
});

function mount() {
  const page = document.createElement('div');
  page.style.overflowY = 'auto';
  document.body.append(page);
  fixtures.push(page);
  Object.defineProperties(page, { clientHeight: { value: 800 }, scrollHeight: { value: 2400 } });
  vi.spyOn(page, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 700, 800));
  page.scrollTop = 400;
  const root = new EditorView({ state: EditorState.create({ doc: 'root',
    extensions: [EditorView.cursorScrollMargin.of({ x: 5, y: 100 }), rootCaretReveal()] }), parent: page });
  views.push(root);
  const port = document.createElement('div');
  port.className = 'cm-table-scroll';
  const table = document.createElement('table');
  const row = table.insertRow();
  const host = row.insertCell();
  port.append(table);
  root.dom.append(port);
  Object.defineProperties(port, { clientWidth: { value: 300 }, scrollWidth: { value: 800 } });
  vi.spyOn(port, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 800));
  vi.spyOn(table, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 20, 800, 400));
  const child = new EditorView({ state: EditorState.create({ doc: 'cell',
    extensions: nestedCaretReveal(root, () => table) }), parent: host });
  views.push(child);
  child.focus();
  vi.spyOn(child, 'coordsAtPos').mockReturnValue({ left: 500, right: 501, top: 380, bottom: 404 });
  const handler = child.state.facet(EditorView.scrollHandler)[0]!;
  const options = { x: 'nearest', y: 'nearest', xMargin: 5, yMargin: 5 } as const;
  return { page, root, port, child, handler, options };
}

describe('root caret scroll admission', () => {
  it('consumes unrequested, pointer and superseded reveals while preserving native keyboard and typing requests', () => {
    const { page, root, options } = mount();
    root.focus();
    const handler = root.state.facet(EditorView.scrollHandler)[0]!;
    const handle = () => handler(root, root.state.selection.main, options);
    expect(handle()).toBe(true);
    root.dispatch({ selection: { anchor: 1 }, scrollIntoView: true, userEvent: 'select.pointer' });
    expect(handle()).toBe(true);
    root.dispatch({ selection: { anchor: 2 }, scrollIntoView: true, userEvent: 'select.keyboard' });
    expect(handle()).toBe(false);
    expect(handle()).toBe(true);
    root.dispatch({ changes: { from: 2, insert: 'x' }, selection: { anchor: 3 }, scrollIntoView: true, userEvent: 'input.type' });
    expect(handle()).toBe(false);
    root.dispatch({ selection: { anchor: 1 }, scrollIntoView: true, userEvent: 'select.keyboard' });
    root.dispatch({ selection: { anchor: 0 }, scrollIntoView: false, userEvent: 'select.mediaSource.toggle' });
    expect(handle()).toBe(true);
    expect(page.scrollTop).toBe(400);
  });

  it('leaves isolated editor scrolling native', () => {
    const view = new EditorView({ doc: 'text', extensions: rootCaretReveal(), parent: document.body });
    views.push(view);
    const handler = view.state.facet(EditorView.scrollHandler)[0]!;
    expect(handler(view, view.state.selection.main, {x: 'nearest', y: 'nearest', xMargin: 5, yMargin: 5})).toBe(false);
  });
});

describe('nested reveal integration', () => {
  it('consumes one native request and measures a page and horizontal scrollport reveal', () => {
    const { page, root, port, child, handler, options } = mount();
    const parked = root.state.selection;
    child.dispatch({ selection: { anchor: 0 }, effects: blockEntryReveal.of('backward'),
      scrollIntoView: true, userEvent: 'select.keyboard' });
    const measure = vi.spyOn(child, 'requestMeasure').mockImplementation(() => {});
    expect(handler(child, child.state.selection.main, options)).toBe(true);
    const request = measure.mock.calls[0]![0]!;
    request.write!(request.read(child), child);
    expect(page.scrollTop).toBe(320);
    expect(port.scrollLeft).toBe(206);
    expect(root.state.selection.eq(parked)).toBe(true);
    expect(root.state.doc.toString()).toBe('root');
    expect(handler(child, child.state.selection.main, options)).toBe(true);
  });
  it('consumes incidental pointer reveal in the page-owned editor', () => {
    const { child, handler, options } = mount();
    child.dispatch({ selection: { anchor: 1 }, scrollIntoView: true, userEvent: 'select.pointer' });
    expect(handler(child, child.state.selection.main, options)).toBe(true);
  });
  it('does not apply a pending reveal after focus transfers', () => {
    const { page, root, child, handler, options } = mount();
    child.dispatch({ selection: { anchor: 0 }, effects: blockEntryReveal.of('backward'),
      scrollIntoView: true, userEvent: 'select.keyboard' });
    const measure = vi.spyOn(child, 'requestMeasure').mockImplementation(() => {});
    expect(handler(child, child.state.selection.main, options)).toBe(true);
    const request = measure.mock.calls[0]![0]!;
    const plan = request.read(child);
    root.focus();
    request.write!(plan, child);
    expect(page.scrollTop).toBe(400);
  });
  it('uses ordinary caret reveal after entry, not the full block', () => {
    const { page, child, handler, options } = mount();
    child.dispatch({ selection: { anchor: 2 }, scrollIntoView: true, userEvent: 'select.keyboard' });
    const measure = vi.spyOn(child, 'requestMeasure').mockImplementation(() => {});
    expect(handler(child, child.state.selection.main, options)).toBe(true);
    const request = measure.mock.calls[0]![0]!;
    request.write!(request.read(child), child);
    expect(page.scrollTop).toBe(400);
  });
});

describe('keyboard selected cell reveal', () => {
  it('reveals the nearest edge and does not jump within an oversized visible cell', () => {
    expect(selectedCellRevealDelta(safe,{start:680,end:740})).toBe(40);
    expect(selectedCellRevealDelta(safe,{start:20,end:80})).toBe(-80);
    expect(selectedCellRevealDelta(safe,{start:0,end:900})).toBe(0);
    expect(selectedCellRevealDelta(safe,{start:800,end:1500})).toBe(700);
  });
  it('measures only the endpoint, and drops a stale request without moving either scrollport', () => {
    const { page, root, port, child } = mount();
    const target = child.dom.parentElement!;
    target.tabIndex = 0;
    target.focus({preventScroll:true});
    vi.spyOn(target,'getBoundingClientRect').mockReturnValue(new DOMRect(450,840,50,40));
    const measure = vi.spyOn(root,'requestMeasure').mockImplementation(()=>{});
    let live = true;
    const parked = root.state.selection;
    revealSelectedCell(root,target,()=>live,{});
    const request = measure.mock.calls[0]![0]!;
    const plan = request.read(root);
    request.write!(plan,root);
    expect(page.scrollTop).toBe(480);
    expect(port.scrollLeft).toBe(200);
    expect(root.state.selection.eq(parked)).toBe(true);
    live = false;
    page.scrollTop = 400;
    port.scrollLeft = 0;
    request.write!(plan,root);
    expect(page.scrollTop).toBe(400);
    expect(port.scrollLeft).toBe(0);
  });
});

describe('shared page clearance in caret reveal', () => {
  it('does not add the layout inset twice on directional entry', () => {
    const {page,child,handler,options}=mount();
    page.setAttribute('data-scroll-viewport','');
    page.style.setProperty('--scroll-viewport-top-inset','48px');
    page.style.setProperty('--scroll-viewport-bottom-inset','48px');
    child.dispatch({selection:{anchor:0},effects:blockEntryReveal.of('backward'),scrollIntoView:true,userEvent:'select.keyboard'});
    const measure=vi.spyOn(child,'requestMeasure').mockImplementation(()=>{});
    expect(handler(child,child.state.selection.main,options)).toBe(true);
    const request=measure.mock.calls[0]![0]!;
    request.write!(request.read(child),child);
    expect(page.scrollTop).toBe(320);
  });
});
