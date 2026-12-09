// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorSelection, EditorState, Compartment } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { markdownLanguageExtension } from '../markdownLanguage';
import { engagementPresentationChanged } from '../sourceMarkerPresentation';
import { liveMarkDecoration } from './liveMarkDecoration';

const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); });

describe('shared decoration invalidation', () => {
  it('distinguishes physical-line engagement from exact range engagement', () => {
    const seen: Array<[boolean, boolean]> = [];
    const record = ViewPlugin.fromClass(class {
      update(update: import('@codemirror/view').ViewUpdate) {
        seen.push([engagementPresentationChanged(update), engagementPresentationChanged(update, 'physical-line')]);
      }
    });
    const mode = new Compartment();
    const view = new EditorView({ parent: document.body, state: EditorState.create({
      doc: '# Heading\n\nBody text', extensions: [markdownLanguageExtension(), mode.of(EditorState.readOnly.of(false)), record],
    }) });
    views.push(view);
    const check = (spec: import('@codemirror/state').TransactionSpec, result: [boolean, boolean]) => {
      seen.length = 0;
      view.dispatch(spec);
      expect(seen.at(-1)).toEqual(result);
    };
    check({ selection: { anchor: 0 } }, [false, false]);
    check({ selection: { anchor: 3 } }, [true, false]);
    check({ selection: { anchor: 12 } }, [true, true]);
    check({ selection: EditorSelection.single(3, 12) }, [true, true]);
    check({ selection: EditorSelection.single(12, 3) }, [false, false]);
    check({ effects: mode.reconfigure(EditorState.readOnly.of(true)) }, [true, true]);
    check({ selection: { anchor: 0 } }, [false, false]);
    check({ effects: mode.reconfigure(EditorState.readOnly.of(false)) }, [true, true]);
    check({ changes: { from: 3, insert: 'x' } }, [true, true]);
  });

  it('does not traverse heading markers again for same-line caret movement', () => {
    const marks = vi.fn((node: import('@lezer/common').SyntaxNodeRef) => {
      const mark = node.node.firstChild!;
      return [{ from: mark.from, to: mark.to }];
    });
    const text = '# Heading\n\nOther';
    const view = new EditorView({ parent: document.body, state: EditorState.create({
      doc: text, selection: { anchor: 3 }, extensions: [markdownLanguageExtension(),
        liveMarkDecoration(name => name === 'ATXHeading1', marks, 'physical-line')],
    }) });
    views.push(view);
    expect(marks).toHaveBeenCalled();
    marks.mockClear();
    view.dispatch({ selection: { anchor: 5 } });
    expect(marks).not.toHaveBeenCalled();
    expect(view.contentDOM.textContent).toContain('#');
    view.dispatch({ selection: { anchor: text.length } });
    expect(marks).toHaveBeenCalled();
    expect(view.contentDOM.textContent).not.toContain('#');
    expect(view.state.doc.toString()).toBe(text);
  });
});
