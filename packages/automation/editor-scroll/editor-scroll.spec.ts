import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { assertIsolatedProfile } from '../atomic-test/isolation';
import { HOME, openNote, registerSpace } from '../atomic-test/specs/helpers';

const root = `${HOME}/Documents/ScrollProbe`;
const noteId = 'note-scroll-probe';
const marker = 'Scroll diagnostic fixture';
type TraceWindow = Window & { __clutterEditorScrollTrace?: string[] };

// The PNG is generated locally (no network, no user files), tall enough
// that the same widget may be clipped at either edge of the viewport.
function seed(): void {
  fs.mkdirSync(root + '/.clutter', { recursive: true });
  fs.mkdirSync(root + '/Assets', { recursive: true });
  execFileSync('python3', ['-c', `
import struct,zlib,sys
def chunk(kind,data):
    return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
w,h=600,1000
data=(b"\\0"+bytes([90,130,180])*w)*h
open(sys.argv[1],"wb").write(b"\\x89PNG\\r\\n\\x1a\\n"+chunk(b"IHDR",struct.pack(">2I5B",w,h,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(data))+chunk(b"IEND",b""))
`, root + '/Assets/scroll-probe.png']);
  const filler = Array.from({ length: 35 }, (_, i) => 'Paragraph ' + (i + 1) + ' for scroll positioning.').join('\n\n');
  fs.writeFileSync(root + '/Probe.md', '---\nid: ' + noteId + '\n---\n' +
    marker + '\n\n' + filler + '\n\n![[Missing diagnostic note]]\n\n![[Assets/scroll-probe.png]]\n\n' + filler + '\n');
}

describe('native editor block selection scroll diagnostic', () => {
  it('captures selection calls, page writes and offsets for clipped blocks', async () => {
    await browser.waitUntil(async () => {
      try { await assertIsolatedProfile({ fakeHome: HOME, approvedRoot: HOME + '/Documents' }); return true; }
      catch { return false; }
    }, { timeout: 30000, timeoutMsg: 'Isolated application did not become ready' });
    const profile = await assertIsolatedProfile({ fakeHome: HOME, approvedRoot: HOME + '/Documents' });
    if (profile.registry !== null) throw new Error('Expected fresh hosted WebKit profile');
    seed();
    await registerSpace(root);
    // Verify note identity before generating any input. Start from the real
    // application, not a mock editor or a separately constructed DOM.
    await openNote(noteId, marker);
    // Locate the source indirectly: the actual widget may be virtualised
    // until the middle of this fixture is brought into the viewport.
    await browser.execute(() => {
      const page = document.querySelector<HTMLElement>('.page__content');
      if (!page) throw new Error('Page scroll owner not found');
      page.scrollTop = Math.floor((page.scrollHeight - page.clientHeight) / 2);
    });
    await browser.waitUntil(async () => browser.execute(() => {
      const image = document.querySelector<HTMLImageElement>('.cm-image-button img');
      return !!image && image.complete && image.naturalHeight > 0 && !!(window as TraceWindow).__clutterEditorScrollTrace?.length;
    }), { timeout: 25000, timeoutMsg: 'Expected loaded fixture image and scroll trace' });
    const initial = await browser.execute(() => {
      const win = window as TraceWindow;
      const trace = win.__clutterEditorScrollTrace ?? [];
      const probes = trace.filter(line => line.includes('"event":"invocation-probes"'));
      const editor = document.querySelector<HTMLElement>('.cm-editor[data-semantic-block-selection]');
      if (!editor) throw new Error('Expected semantic selection owner');
      win.__clutterEditorScrollTrace = [];
      return { probes, userAgent: navigator.userAgent };
    });
    console.log('SCROLL_DIAGNOSTIC_ENV ' + JSON.stringify(initial));
    const samples: unknown[] = [];
    const prepare = async (edge: string) => {
      await browser.execute(() => {
        const editor = document.querySelector<HTMLElement>('.page__content .cm-editor[data-semantic-block-selection]');
        const content = editor?.querySelector<HTMLElement>('.cm-content');
        if (!content || !editor) throw new Error('Missing root editor');
        content.focus({ preventScroll: true });
        // Escape from an ordinary caret enters block mode; reset only active selection.
        if (editor.dataset.semanticBlockSelection === 'active') {
          content.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        }
      });
      await browser.waitUntil(() => browser.execute(() =>
        document.querySelector<HTMLElement>('.page__content .cm-editor[data-semantic-block-selection]')?.dataset.semanticBlockSelection === 'inactive'
      ), { timeout: 3000, timeoutMsg: 'Could not reset previous semantic selection' });
      await browser.execute((which: string) => {
        const page = document.querySelector<HTMLElement>('.page__content')!;
        const image = page.querySelector<HTMLElement>('.cm-image-button')!;
        if (!image) throw new Error('Image not rendered');
        const p = page.getBoundingClientRect(), r = image.getBoundingClientRect();
        const target = which === 'top' ? p.top + 75 - r.bottom :
          which === 'bottom' ? p.bottom - 100 - r.top :
          (p.top + p.bottom - r.top - r.bottom) / 2;
        page.scrollTop -= target;
      }, edge);
      await browser.pause(300);
      return browser.execute(() => {
        const page = document.querySelector<HTMLElement>('.page__content')!;
        const button = page.querySelector<HTMLElement>('.cm-image-button')!;
        const media = button.closest<HTMLElement>('[data-block-range-from][data-block-range-to]');
        if (!media) throw new Error('Image has no canonical source provenance');
        const from = Number(media.dataset.blockRangeFrom), to = Number(media.dataset.blockRangeTo);
        if (!Number.isInteger(from) || !Number.isInteger(to) || from >= to) throw new Error('Invalid image source span');
        const p = page.getBoundingClientRect(), r = button.getBoundingClientRect();
        const low = Math.max(p.top + 8, r.top + 2), high = Math.min(p.bottom - 50, r.bottom - 2);
        if (high <= low) throw new Error('No unobscured image area');
        const y = Math.round((low + high) / 2), x = Math.round((r.left + r.right) / 2);
        const hit = document.elementFromPoint(x, y);
        if (!hit || !button.contains(hit)) throw new Error('No visible image hit target at ' + x + ',' + y);
        (window as TraceWindow).__clutterEditorScrollTrace = [];
        return { x, y, from, to, before: page.scrollTop, rect: [r.top, r.bottom],
          viewport: [p.top, p.bottom], hit: hit.tagName };
      });
    };
    const collect = async (edge: string, input: string, point: Awaited<ReturnType<typeof prepare>>) => {
      await browser.pause(350);
      const observed = await browser.execute(() => {
        const page = document.querySelector<HTMLElement>('.page__content')!;
        const editor = page.querySelector<HTMLElement>('.cm-editor[data-semantic-block-selection]')!;
        const win = window as TraceWindow;
        const trace = win.__clutterEditorScrollTrace ?? [];
        win.__clutterEditorScrollTrace = [];
        return { after: page.scrollTop, mode: editor.dataset.semanticBlockSelection,
          nativeCollapsed: document.getSelection()?.isCollapsed, trace };
      });
      const { trace, ...result } = observed;
      const events = trace.map(line => JSON.parse(line));
      const semantic = events.filter(e => e.event === 'update' &&
        e.transactions?.some((tr: { userEvent?: string }) => tr.userEvent === 'select.semanticBlock'));
      const last = semantic.at(-1);
      const selected = result.mode === 'active' && result.nativeCollapsed === false &&
        last?.ranges?.length === 1 &&
        Math.min(...last.ranges[0]) === point.from && Math.max(...last.ranges[0]) === point.to;
      const sample = { edge, input, ...point, ...result, selected, delta: result.after - point.before,
        trustedPointer: events.some(e => ['pointerdown','mousedown','click'].includes(e.event) && e.trusted === true),
        nativeCalls: events.filter(e => e.event === 'native-selection-call').map(e => e.method),
        jsScrollWrites: events.filter(e => e.event === 'js-scroll-write').length };
      console.log('SCROLL_DIAGNOSTIC_SAMPLE ' + JSON.stringify(sample));
      for (const line of trace) console.log('SCROLL_DIAGNOSTIC_TRACE ' + line);
      samples.push(sample);
      return selected;
    };
    let valid = 0;
    for (const edge of ['middle', 'bottom', 'top', 'top', 'bottom'] as const) {
      let point = await prepare(edge);
      try {
        await browser.performActions([{ type: 'pointer', id: 'scroll-probe', parameters: { pointerType: 'mouse' }, actions: [
          { type: 'pointerMove', duration: 100, x: point.x, y: point.y, origin: 'viewport' },
          { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 100 }, { type: 'pointerUp', button: 0 },
        ] }]);
      } catch (error) {
        console.log('SCROLL_DIAGNOSTIC_POINTER_LIMIT ' + String(error));
      } finally {
        try { await browser.releaseActions(); } catch (error) {
          console.log('SCROLL_DIAGNOSTIC_RELEASE_LIMIT ' + String(error));
        }
      }
      if (await collect(edge, 'webdriver-pointer', point)) { valid++; continue; }
      // A successful WebDriver response does not prove actual delivery.
      // Fallback uses real app listeners and WKWebView selection APIs,
      // but is NOT trusted/OS-level pointer evidence.
      point = await prepare(edge);
      await browser.execute(({ x, y }) => {
        const target = document.elementFromPoint(x, y);
        if (!target?.closest('.cm-image-button')) throw new Error('Fallback target changed');
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
          const init = { bubbles: true, cancelable: true, composed: true,
            clientX: x, clientY: y, button: 0, buttons: type.endsWith('down') ? 1 : 0, detail: 1 };
          const event = type.startsWith('pointer') && typeof PointerEvent !== 'undefined'
            ? new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true })
            : new MouseEvent(type, init);
          target.dispatchEvent(event);
        }
      }, { x: point.x, y: point.y });
      if (await collect(edge, 'synthetic-dom-pointer', point)) valid++;
    }
    if (valid !== 5) throw new Error('Incomplete diagnostic: ' + valid + '/5 verified source selections');
    console.log('SCROLL_DIAGNOSTIC_COMPLETE ' + JSON.stringify(samples));
  });
});
