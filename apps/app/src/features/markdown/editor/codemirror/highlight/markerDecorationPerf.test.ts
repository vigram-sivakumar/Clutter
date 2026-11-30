// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { EditorState, EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { markdownLanguageExtension } from '../markdownLanguage';
import { inlineLivePreviewRegion } from './inlineLivePreviewRegion';
import { createInlineLivePreviewParticipants } from './inlineLivePreviewParticipants';

const noResolvers = { resolveTag: () => undefined, resolveDate: () => undefined };

/**
 * Diagnostic timing for the shared inline Live Preview decoration pass
 * (Pass 2's E5) on a large, densely-formatted document. Not a strict
 * regression gate — no established baseline exists yet to compare
 * against — this records a first measurement so a future change has
 * something to compare to. See docs/editor-architecture-decisions.md's
 * "ordinary-marker verification (2026-08-27)" entry for the recorded
 * numbers and interpretation.
 */
describe('inlineLivePreviewRegion — decoration build performance (diagnostic, not a gate)', () => {
  it('measures full-doc decoration build cost on a 5,000-line densely-formatted document', () => {
    const lines: string[] = [];
    for (let i = 0; i < 5000; i++) {
      lines.push(
        `Line ${i}: **bold${i}** and *italic${i}* with ~~strike${i}~~ plus ==highlight${i}== and \`code${i}\` end.`
      );
    }
    const doc = lines.join('\n');

    const parent = document.createElement('div');
    const stateStart = performance.now();
    const state = EditorState.create({
      doc,
      selection: EditorSelection.cursor(0),
      extensions: [
        markdownLanguageExtension(),
        inlineLivePreviewRegion(createInlineLivePreviewParticipants(noResolvers)),
      ],
    });

    const stateMs = performance.now() - stateStart;
    const mountStart = performance.now();
    const view = new EditorView({ state, parent });
    const mountEnd = performance.now();

    // Move the caret across the document; the shared pass rebuilds the
    // visible ranges on selection changes (not the entire document).
    const report = process.env.CLUTTER_RENDER_REPORT === '1';
    const moves: number[] = [];
    const treeLengthAtMount = syntaxTree(view.state).length;
    const moveStart = performance.now();
    const sampleCount = 50;
    for (let i = 0; i < sampleCount; i++) {
      const pos = Math.floor((doc.length / sampleCount) * i);
      const start = report ? performance.now() : 0;
      view.dispatch({ selection: EditorSelection.cursor(pos) });
      if (report) moves.push(performance.now() - start);
    }
    const moveEnd = performance.now();

    const mountMs = mountEnd - mountStart;
    const avgMoveMs = (moveEnd - moveStart) / sampleCount;

    if (report) {
      const edits: number[] = [];
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        view.dispatch({ changes: { from: 0, to: 1, insert: i % 2 === 0 ? 'l' : 'L' } });
        edits.push(performance.now() - start);
      }
      const stats = (values: number[]) => {
        const sorted = [...values].sort((a, b) => a - b);
        return { medianMs: sorted[Math.floor(sorted.length / 2)], maxMs: sorted.at(-1) };
      };
      console.log(JSON.stringify({
        diagnostic: 'inline-render-v1', lines: lines.length, docLength: doc.length,
        treeLengthAtMount, treeLengthAtEnd: syntaxTree(view.state).length,
        visibleRanges: view.visibleRanges.map(({ from, to }) => ({ from, to })),
        stateMs, mountMs, selection: stats(moves), edit: stats(edits),
        note: 'jsdom, inline-only extension, dispatch time; not native layout/paint',
      }));
    }

    view.destroy();

    // Loose sanity bounds only — this is a diagnostic measurement, not a
    // tuned performance gate. A real regression would blow past these by
    // an order of magnitude, not marginally.
    expect(mountMs).toBeLessThan(2000);
    expect(avgMoveMs).toBeLessThan(200);
  });
});


// Only registered for an explicit diagnostic run. Retain the original
// fixture and bounds above. Split transaction/state work from view update
// on the exact same transaction (no forced parsing and no second dispatch).
if (process.env.CLUTTER_RENDER_REPORT === '1') {
  it('attributes edit cost by block structure and inline presentation', { timeout: 60_000 }, () => {
    const stats = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return { medianMs: sorted[Math.floor(sorted.length / 2)], maxMs: sorted.at(-1) };
    };
    for (const count of [500, 5000]) {
      const lines = Array.from({ length: count }, (_, i) =>
        'Line ' + i + ': **bold' + i + '** and *italic' + i + '* with ~~strike' + i +
        '~~ plus ==highlight' + i + '== and ' + String.fromCharCode(96) + 'code' + i + String.fromCharCode(96) + ' end.'
      );
      for (const blockSize of [count, 20]) {
        const doc = lines.map((line, i) => i > 0 && i % blockSize === 0 ? '\n' + line : line).join('\n');
        for (const inline of [false, true]) {
          const parent = document.createElement('div');
          document.body.appendChild(parent);
          let view: EditorView | undefined;
          try {
            const start = performance.now();
            const state = EditorState.create({
              doc,
              selection: EditorSelection.cursor(0),
              extensions: [
                markdownLanguageExtension(),
                ...(inline ? [inlineLivePreviewRegion(createInlineLivePreviewParticipants(noResolvers))] : []),
              ],
            });
            const stateMs = performance.now() - start;
            view = new EditorView({ state, parent });
            const initial = syntaxTree(view.state);
            const topLevel: Record<string, number> = {};
            for (let node = initial.topNode.firstChild; node; node = node.nextSibling) {
              topLevel[node.name] = (topLevel[node.name] ?? 0) + 1;
            }
            const initialFull = syntaxTreeAvailable(view.state, view.state.doc.length);
            const transactionTimes: number[] = [];
            const viewTimes: number[] = [];
            const totalTimes: number[] = [];
            let fullAfterEdit = 0;
            for (let i = 0; i < 6; i++) {
              const at = performance.now();
              const transaction = view.state.update({ changes: { from: 0, to: 1, insert: i % 2 === 0 ? 'l' : 'L' } });
              // Materialize the state and read the current parser field.
              // This does not extend the parser's normal time budget.
              const next = transaction.state;
              syntaxTree(next);
              const afterState = performance.now();
              view.update([transaction]);
              const afterView = performance.now();
              transactionTimes.push(afterState - at);
              viewTimes.push(afterView - afterState);
              totalTimes.push(afterView - at);
              if (syntaxTreeAvailable(view.state, view.state.doc.length)) fullAfterEdit++;
            }
            expect(view.state.doc.toString()).toBe(doc);
            console.log(JSON.stringify({
              diagnostic: 'inline-render-attribution-v1',
              lines: count, blockSize, inline, docLength: doc.length,
              topLevel, initialFull, initialTreeLength: initial.length,
              fullAfterEdit, edits: totalTimes.length, stateMs,
              transaction: stats(transactionTimes), view: stats(viewTimes), total: stats(totalTimes),
              visibleRanges: view.visibleRanges.map(({ from, to }) => ({ from, to })),
              note: 'jsdom; transaction includes state/parser field, view includes remaining view work; no forced parse or native paint',
            }));
          } finally {
            view?.destroy();
            parent.remove();
          }
        }
      }
    }
  });
}
