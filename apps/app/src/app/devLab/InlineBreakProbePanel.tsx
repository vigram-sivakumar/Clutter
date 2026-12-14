/** TEMPORARY Design Lab sample; uses the real editor factory, no vault. */
import { useEffect, useRef, useState } from 'react';
import { EditorView } from '@codemirror/view';
import { undoDepth, redoDepth } from '@codemirror/commands';
import { createEditorView } from '@features/markdown/editor/codemirror/createEditorView';
import { buildEditorExtensions } from '@features/markdown/editor/codemirror/buildEditorExtensions';
import { rootCaretReveal } from '@features/markdown/editor/codemirror/caretReveal';
import { inlineBreakProbe, probeBreakRanges } from './inlineBreakProbe';
import '@features/markdown/editor/MarkdownEditor.css';

const fixture = [
  'Plain text<br>Second line<br><br>Fourth line',
  '',
  '- [ ] Review the design<br>Update the components',
  '- [ ] Next task',
  '',
  '- Bullet<br>Continuation',
  '- Next bullet',
  '',
  '1. Ordered<br>Continuation',
  '2. Next item',
  '',
  '> Quote<br>Continuation',
  '',
  '" Custom quote<br>Continuation',
  '',
  '~~Struck text<br>continued~~',
  '',
  'Literal code: `<br>`; escaped: \\<br>; invalid: <br class="x">',
  '',
  '# Heading stays ordinary',
  '',
  '| A | B |',
  '| --- | --- |',
  '| One<br>Two | Three |',
  '',
  'Trailing break<br>',
  '',
  '<br><br>',
  '',
  'Last paragraph',
].join('\n');

export function InlineBreakProbe() {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [snapshot, setSnapshot] = useState('');
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;
    let frame: number | undefined;
    const inspect = (view: EditorView) => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = undefined;
        const cursor = view.state.selection.main;
        const coords = view.coordsAtPos(cursor.head, cursor.assoc || 1);
        setSnapshot(JSON.stringify({
          source: view.state.doc.toString(),
          anchor: cursor.anchor, head: cursor.head, assoc: cursor.assoc,
          caret: coords ? { x: coords.left, top: coords.top, bottom: coords.bottom } : null,
          breaks: probeBreakRanges(view.state),
          undo: undoDepth(view.state), redo: redoDepth(view.state),
        }, null, 2));
      });
    };
    const view = createEditorView({
      parent, doc: fixture,
      extensions: [
        inlineBreakProbe,
        ...buildEditorExtensions({
          hostPageId: 'dev-inline-break-probe', readOnly: false,
          resolveWikiLink: () => undefined, resolveEmbedImage: () => undefined,
          resolveEmbedPdf: () => undefined, onImageClick: () => undefined,
          onOpenImageMenu: () => undefined, onPdfEmbedClick: () => undefined,
          onOpenPdfMenu: () => undefined, resolveImageSrc: () => undefined,
          resolveTag: () => undefined, resolveDate: () => undefined,
        }),
        rootCaretReveal(),
        EditorView.updateListener.of(update => {
          if (update.docChanged || update.selectionSet || update.geometryChanged) inspect(update.view);
        }),
      ],
    });
    viewRef.current = view;
    inspect(view);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      viewRef.current = null;
      view.destroy();
    };
  }, []);

  return <section className="dev-lab__cell">
    <h2 className="dev-lab__group">Inline break experiment — no note writes</h2>
    <p>Use Shift+Enter inside task, list, quote and paragraph text. Check repeated and trailing breaks, arrows, selection, Backspace/Delete, ordinary Enter and undo/redo. Root break-only HTML and headings remain outside the probe.</p>
    <button type="button" onClick={() => setNarrow(value => !value)}>{narrow ? 'Widen' : 'Narrow'} editor</button>
    <button type="button" onClick={() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: fixture }, selection: { anchor: 0 } });
      view.focus();
    }}>Reset fixture</button>
    <div className="dev-lab__grid">
      <div className="dev-lab__editor">
        <div className="markdown__editor" style={{ width: narrow ? 260 : '100%' }} ref={hostRef} />
      </div>
      <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}>{snapshot}</pre>
    </div>
  </section>;
}
