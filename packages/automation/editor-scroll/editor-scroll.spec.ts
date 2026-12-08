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
    for (const edge of ['bottom', 'top', 'middle', 'top', 'bottom'] as const) {
      // Clear semantic intent by selecting text through the existing root.
      // Then position the page as a fixture operation, never a proposed fix.
      await browser.execute(() => {
        const editor = document.querySelector<HTMLElement>('.cm-editor[data-semantic-block-selection]');
        const content = editor?.querySelector<HTMLElement>('.cm-content');
        if (!content) throw new Error('Missing root editor');
        content.focus({ preventScroll: true });
        content.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
      await browser.pause(200);
      await browser.execute((which: string) => {
        const page = document.querySelector<HTMLElement>('.page__content');
        const image = document.querySelector<HTMLElement>('.cm-image-button');
        if (!page || !image) throw new Error('Image not rendered');
        const p = page.getBoundingClientRect(), r = image.getBoundingClientRect();
        const target = which === 'top' ? p.top + 35 - r.bottom :
          which === 'bottom' ? p.bottom - 35 - r.top :
          (p.top + p.bottom - r.top - r.bottom) / 2;
        page.scrollTop -= target;
      }, edge);
      await browser.pause(250);
      const point = await browser.execute(() => {
        const page = document.querySelector<HTMLElement>('.page__content')!;
        const button = document.querySelector<HTMLElement>('.cm-image-button')!;
        const p = page.getBoundingClientRect(), r = button.getBoundingClientRect();
        const y = Math.round((Math.max(p.top + 8, r.top) + Math.min(p.bottom - 8, r.bottom)) / 2);
        const x = Math.round((r.left + r.right) / 2);
        const hit = document.elementFromPoint(x, y);
        if (!hit || !button.contains(hit)) throw new Error('No visible image hit target at ' + x + ',' + y);
        return { x, y, before: page.scrollTop, rect: [r.top, r.bottom], viewport: [p.top, p.bottom] };
      });
      let input = 'webdriver-pointer';
      try {
        await browser.performActions([{ type: 'pointer', id: 'scroll-probe', parameters: { pointerType: 'mouse' }, actions: [
          { type: 'pointerMove', duration: 0, x: point.x, y: point.y, origin: 'viewport' },
          { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 },
        ] }]);
        await browser.releaseActions();
      } catch (error) {
        // Some embedded driver builds lack W3C pointer actions. Explicitly
        // label fallback; it exercises actual app listeners and native
        // selection APIs, but not OS pointer delivery.
        input = 'synthetic-dom-pointer';
        console.log('SCROLL_DIAGNOSTIC_POINTER_LIMIT ' + String(error));
        await browser.execute(({ x, y }) => {
          const target = document.elementFromPoint(x, y);
          if (!target?.closest('.cm-image-button')) throw new Error('Fallback target changed');
          for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
            target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
              clientX: x, clientY: y, button: 0, buttons: type.endsWith('down') ? 1 : 0, detail: 1 }));
          }
        }, { x: point.x, y: point.y });
      }
      await browser.pause(350);
      const result = await browser.execute(() => {
        const page = document.querySelector<HTMLElement>('.page__content')!;
        const editor = document.querySelector<HTMLElement>('.cm-editor[data-semantic-block-selection]')!;
        return { after: page.scrollTop, mode: editor.dataset.semanticBlockSelection,
          nativeCollapsed: document.getSelection()?.isCollapsed };
      });
      const sample = { edge, input, ...point, ...result, delta: result.after - point.before };
      samples.push(sample);
      console.log('SCROLL_DIAGNOSTIC_SAMPLE ' + JSON.stringify(sample));
      // A no-jump run is still evidence; selecting no block is not.
      if (result.mode !== 'active') throw new Error('Fixture click did not select an actual semantic block');
      const trace = await browser.execute(() => {
        const win = window as TraceWindow;
        const lines = win.__clutterEditorScrollTrace ?? [];
        win.__clutterEditorScrollTrace = [];
        return lines;
      });
      for (const line of trace) console.log('SCROLL_DIAGNOSTIC_TRACE ' + line);
    }
    console.log('SCROLL_DIAGNOSTIC_COMPLETE ' + JSON.stringify(samples));
  });
});
