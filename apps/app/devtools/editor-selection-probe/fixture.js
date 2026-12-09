import { EditorState, EditorSelection } from '@codemirror/state';
import { EditorView, Decoration, WidgetType, drawSelection } from '@codemirror/view';
import { observeInvocation } from '../../src/features/markdown/editor/codemirror/editorScrollTraceProbe';

// Real pinned CM6, no Clutter application imports other than the passive probe.
// The raw DOM arm mimics observed line/offset/buffer structure, not the full renderer.
const $ = id => document.getElementById(id);
const stage = $('stage'), status = $('status');
const lines = [...Array.from({length: 38}, (_, i) => 'Synthetic paragraph ' + (i + 1)), '[NOTE A]', '', 'Between blocks', '[IMAGE B]', ...Array.from({length: 36}, (_, i) => 'Trailing paragraph ' + (i + 1))];
const source = lines.join('\n');
const markers = Object.fromEntries(['A','B'].map(id => {
  const text = id === 'A' ? '[NOTE A]' : '[IMAGE B]';
  const from = source.indexOf(text);
  return [id, {from, to: from + text.length}];
}));
const imageUrl = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="660" height="400"><rect width="660" height="400" fill="#b9c9dc"/><path d="M0 350L170 130L300 290L480 80L660 350V400H0Z" fill="#6f8caa"/><circle cx="520" cy="80" r="35" fill="#f6e7b0"/></svg>');
const bufferUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
let view = null, content = null, scroller = null, active = null, generation = 0, trial = 0;
let detaches = [], cleanupEvents = null;
let records = [];
const config = () => Object.fromEntries(['engine','owner','buffers','prior','position','target'].map(id => [id, $(id).value]));
const rect = el => {
  const r = el.getBoundingClientRect();
  return [r.top, r.bottom, r.width, r.height].map(n => Math.round(n * 10) / 10);
};
const widget = id => stage.querySelector('.probe-widget[data-id="' + id + '"]');
const kind = node => node?.nodeType === Node.TEXT_NODE ? '#text' : node?.nodeName;
function emit(event, detail = {}) {
  const row = {trial, ms: Math.round(performance.now()), event, ...detail};
  records.push(JSON.stringify(row));
  if (records.length > 1500) records.shift();
  window.webkit?.messageHandlers?.trace?.postMessage(JSON.stringify(row));
}
function snapshot(event) {
  if (!active || !scroller || !content) return;
  const s = getSelection(), range = s.rangeCount ? s.getRangeAt(0) : null;
  emit(event, {
    top: scroller.scrollTop, viewport: rect(scroller), scrollHeight: scroller.scrollHeight,
    selected: view ? [view.state.selection.main.anchor, view.state.selection.main.head] : null,
    native: {anchor: kind(s.anchorNode), anchorOffset: s.anchorOffset, focus: kind(s.focusNode), focusOffset: s.focusOffset, collapsed: s.isCollapsed,
      range: range ? rect(range) : null,
      anchorLine: s.anchorNode instanceof Element ? rect(s.anchorNode) : null,
      focusLine: s.focusNode instanceof Element ? rect(s.focusNode) : null},
    widgets: ['A','B'].map(id => {
      const el = widget(id);
      return el ? {id, rect: rect(el), parent: el.parentElement.className,
        previous: el.previousElementSibling?.className, next: el.nextElementSibling?.className} : {id, missing: true};
    }),
    focused: document.activeElement === content, windowScroll: scrollY,
  });
}
function makeWidget(id) {
  const el = document.createElement('div');
  el.className = 'probe-widget';
  el.dataset.id = id;
  el.contentEditable = 'false';
  if (id === 'B') {
    const image = document.createElement('img');
    image.src = imageUrl;
    image.alt = 'Synthetic image';
    el.append(image);
  } else {
    const note = document.createElement('div');
    note.className = 'note-body';
    for (let i = 0; i < 8; i++) {
      const p = document.createElement('p');
      p.textContent = 'Synthetic note content — row ' + (i + 1);
      note.append(p);
    }
    el.append(note);
  }
  return el;
}
class FixtureWidget extends WidgetType {
  constructor(id) { super(); this.id = id; }
  eq(other) { return this.id === other.id; }
  toDOM() { return makeWidget(this.id); }
  ignoreEvent() { return true; }
}
function buffer() {
  const el = document.createElement('img');
  el.className = 'cm-widgetBuffer';
  el.src = bufferUrl; el.alt = ''; el.setAttribute('aria-hidden', 'true');
  return el;
}
function rawMount() {
  const editor = document.createElement('div'); editor.className = 'raw-editor';
  const inner = document.createElement('div'); inner.className = 'raw-scroller';
  content = document.createElement('div'); content.className = 'raw-content cm-content';
  content.contentEditable = 'true'; content.spellcheck = false;
  for (const text of lines) {
    const line = document.createElement('div'); line.className = 'cm-line';
    const id = text === '[NOTE A]' ? 'A' : text === '[IMAGE B]' ? 'B' : null;
    if (id) line.append(buffer(), makeWidget(id), buffer());
    else if (text) line.textContent = text;
    else line.append(document.createElement('br'));
    content.append(line);
  }
  inner.append(content); editor.append(inner); stage.append(editor);
  return inner;
}
function mount(cfg) {
  cleanupEvents?.abort();
  for (const detach of detaches.splice(0)) detach();
  view?.destroy(); view = null;
  stage.replaceChildren();
  stage.className = cfg.owner + (cfg.buffers === 'zero' ? ' zero-buffers' : '');
  let inner;
  if (cfg.engine === 'raw') inner = rawMount();
  else {
    const decorations = Decoration.set(Object.entries(markers).map(([id, m]) =>
      Decoration.replace({widget: new FixtureWidget(id), block: cfg.engine === 'cm-block'}).range(m.from, m.to)), true);
    view = new EditorView({parent: stage, state: EditorState.create({
      doc: source, extensions: [drawSelection({drawRangeCursor: false}),
        EditorView.decorations.of(decorations),
        EditorView.contentAttributes.of({spellcheck: 'false'}),
        EditorView.lineWrapping],
    })});
    content = view.contentDOM; inner = view.scrollDOM;
  }
  scroller = cfg.owner === 'outer' ? stage : inner;
}
function paint(id, target) {
  for (const el of stage.querySelectorAll('.probe-widget')) {
    el.dataset.selected = String(el.dataset.id === id);
    el.dataset.target = String(el.dataset.id === target);
  }
}
function select(id, caret = false) {
  if (view) {
    const m = markers[id];
    view.dispatch({selection: caret ? EditorSelection.cursor(m.from - 1) : EditorSelection.range(m.from, m.to), scrollIntoView: false});
  } else {
    const s = getSelection();
    const line = widget(id).parentElement;
    if (caret) {
      let previous = line.previousElementSibling;
      while (previous && previous.firstChild?.nodeType !== Node.TEXT_NODE) previous = previous.previousElementSibling;
      if (!previous) throw Error('Missing synthetic caret line');
      s.collapse(previous.firstChild, previous.firstChild.length);
    } else {
      // Same observed directed DOM selection as the app: line 0 -> 2.
      s.collapse(line, 0);
      s.extend(line, 2);
    }
  }
}
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
async function settle() { await nextFrame(); await nextFrame(); await new Promise(r => setTimeout(r, 100)); }
function installObservers() {
  const abort = cleanupEvents = new AbortController();
  const options = {passive: true, signal: abort.signal};
  const s = getSelection();
  for (const key of ['collapse','extend','setBaseAndExtent','setPosition','addRange','removeAllRanges']) {
    const detach = observeInvocation(s, key, args => {
      if (!active?.clicked) return;
      emit('native-call', {method:key, offset:typeof args[1] === 'number' ? args[1] : null, stack:new Error().stack?.split('\n').slice(1,8)});
    });
    if (detach) detaches.push(detach);
  }
  for (const key of ['scrollTop','scrollTo','scrollBy','scroll']) {
    const detach = observeInvocation(scroller, key, args => {
      if (!active?.clicked) return;
      emit('js-scroll-write', {method:key, value:typeof args[0] === 'number' ? args[0] : null, stack:new Error().stack?.split('\n').slice(1,8)});
    });
    if (detach) detaches.push(detach);
  }
  emit('probes', {installed: detaches.length, expected: 10});
  scroller.addEventListener('scroll', () => {
    if (active?.clicked) emit('scroll', {top: scroller.scrollTop});
  }, options);
  document.addEventListener('selectionchange', () => {
    if (active?.clicked) snapshot('selectionchange');
  }, options);
  stage.addEventListener('mousedown', e => {
    const target = e.target.closest?.('.probe-widget');
    if (!target || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
  }, {capture:true, signal:abort.signal});
  stage.addEventListener('click', e => {
    const target = e.target.closest?.('.probe-widget');
    if (!target || !active || active.clicked || !active.ready || target.dataset.id !== active.cfg.target || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const current = active;
    snapshot('before-click');
    current.before = scroller.scrollTop;
    current.clicked = true;
    emit('click', {trusted:e.isTrusted, x:e.clientX, y:e.clientY, config:current.cfg});
    // No geometry reads between native invocations or the CM6 transaction.
    select(current.cfg.target);
    requestAnimationFrame(() => {
      if (active !== current) return;
      paint(current.cfg.target, null);
      snapshot('frame');
    });
    setTimeout(() => {
      if (active !== current) return;
      snapshot('settled');
      const delta = scroller.scrollTop - current.before;
      emit('result', {config: current.cfg, before: current.before, after: scroller.scrollTop, delta});
      status.textContent = 'Trial ' + trial + ': ' + current.before + ' → ' + scroller.scrollTop + ' px (Δ ' + delta + '). Prepare another trial.';
    }, 250);
  }, {capture:true, signal:abort.signal});
}
async function prepare() {
  const seq = ++generation;
  active = null;
  $('prepare').disabled = true;
  status.textContent = 'Preparing synthetic fixture…';
  const cfg = config();
  trial++;
  try {
    mount(cfg);
    const other = cfg.target === 'A' ? 'B' : 'A';
    // Materialise the previous selection, then the target. CM6 can
    // virtualise its DOM; fail loudly rather than use fabricated geometry.
    if (view) view.dispatch({effects: EditorView.scrollIntoView(markers[other].from, {y:'center'})});
    await settle();
    if (!widget(other)) throw Error('Previous widget is not rendered');
    if (view) view.focus(); else content.focus({preventScroll:true});
    select(other, cfg.prior === 'caret');
    await settle();
    if (view && !widget(cfg.target)) {
      view.dispatch({effects: EditorView.scrollIntoView(markers[cfg.target].from, {y:'center'})});
      await settle();
    }
    const target = widget(cfg.target);
    if (!target) throw Error('Target widget is not rendered');
    await Promise.all(Array.from(stage.querySelectorAll('.probe-widget img')).map(image => image.decode().catch(() => {})));
    const viewport = scroller.getBoundingClientRect(), bounds = target.getBoundingClientRect();
    const desired = cfg.position === 'top' ? viewport.top + 140 - bounds.height :
      cfg.position === 'bottom' ? viewport.bottom - 140 :
      cfg.position === 'center' ? viewport.top + (scroller.clientHeight - bounds.height) / 2 : viewport.top + 75;
    scroller.scrollTop += bounds.top - desired;
    await settle();
    if (seq !== generation) return;
    const visible = widget(cfg.target);
    if (!visible) throw Error('Target disappeared after initial scroll');
    const r = visible.getBoundingClientRect(), v = scroller.getBoundingClientRect();
    if (r.bottom <= v.top || r.top >= v.bottom) throw Error('Target is not visible');
    const native = getSelection();
    const expected = markers[other];
    if (view && (cfg.prior === 'block'
      ? view.state.selection.main.from !== expected.from || view.state.selection.main.to !== expected.to
      : !view.state.selection.main.empty)) throw Error('Previous logical selection was lost during setup');
    if (!native.anchorNode || !content.contains(native.anchorNode) || native.isCollapsed !== (cfg.prior === 'caret'))
      throw Error('Previous native selection was not established');
    active = {cfg, ready:true, clicked:false};
    paint(cfg.prior === 'block' ? other : null, cfg.target);
    emit('prepared', {config:cfg, actualVisible: [r.top, r.bottom], viewport:[v.top,v.bottom]});
    installObservers();
    snapshot('baseline');
    status.textContent = 'Trial ' + trial + ' ready — click ' + cfg.target + ' once. Previous ' + cfg.prior + '; scroll ' + scroller.scrollTop + ' px.';
  } catch (err) {
    emit('setup-error', {config:cfg, error:String(err)});
    status.textContent = String(err);
  } finally {
    $('prepare').disabled = false;
  }
}
$('prepare').addEventListener('click', () => void prepare());
$('copy').addEventListener('click', () => {
  window.webkit?.messageHandlers?.copyEvidence?.postMessage(records.join('\n'));
  status.textContent = 'Evidence copied (' + records.length + ' records).';
});
$('clear').addEventListener('click', () => { records = []; status.textContent = 'Evidence cleared.'; });
emit('environment', {userAgent:navigator.userAgent, viewport:[innerWidth,innerHeight], dpr:devicePixelRatio});
