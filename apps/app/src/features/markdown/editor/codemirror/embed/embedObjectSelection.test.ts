// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { forceParsing } from '@codemirror/language';
import { defaultKeymap, history, undo, redo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { imageUiStateField } from '../image/imageUiState';
import { structuralBlockNormalization } from '../block-ownership/structuralNormalization';

import {
  embedObjectSelectionField,
  embedObjectSelectionChanged,
  selectEmbedObject,
  embedObjectSelectionKeymap,
  selectInsertedEmbeds,
  syncEmbedObjectSelection,
} from './embedObjectSelection';

function mount(doc: string, anchor = 0, readOnly = false): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    selection: { anchor },
    extensions: [
      markdownLanguageExtension(),
      structuralBlockNormalization(),
      history(),
      imageUiStateField,
      ...(readOnly ? [EditorState.readOnly.of(true)] : []),
      embedObjectSelectionField,
      embedObjectSelectionKeymap(),
      keymap.of(defaultKeymap),
    ],
  });
  const view = new EditorView({ state, parent });
  forceParsing(view);
  return view;
}

function press(view: EditorView, key: string, shiftKey = false): void {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
  );
}

function addRenderedEmbedMarker(view: EditorView, from: number): HTMLElement {
  const marker = document.createElement('div');
  marker.dataset.embedFrom = String(from);
  view.dom.append(marker);
  return marker;
}

/** Select explicitly, rather than depending on the retired caret-arrow admission. */
function selectRendered(view: EditorView, from: number): void {
  selectEmbedObject(view, from, view.state.doc.lineAt(from).to);
}

describe('embedObjectSelectionKeymap', () => {
  // CM6 normally defers composing keydowns. Exercise the delivered
  // compatibility bindings directly, including arrows that can insert
  // a terminal line. This is not a native IME simulation.
  it.each(['Enter', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape'])(
    'does not change selected object, source or history on composing %s', key => {
      const source = '![[note]]';
      const view = mount(source);
      addRenderedEmbedMarker(view, 0);
      selectRendered(view, 0);
      expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: source.length });
      const composing = vi.spyOn(view, 'composing', 'get').mockReturnValue(true);
      try {
        const before = view.state;
        expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, cancelable: true }), 'editor')).toBe(true);
        expect(view.state).toBe(before);
        expect(undoDepth(view.state)).toBe(0);
      } finally {
        composing.mockRestore();
        view.destroy();
      }
    }
  );

  it.each(['Backspace', 'Delete'])('does not remove an adjacent blank or arm an object on composing %s', key => {
    const embed = '![[note]]';
    const source = 'Before\n\n' + embed + '\n\nAfter';
    const from = source.indexOf(embed);
    const view = mount(source, key === 'Backspace' ? from + embed.length + 1 : from - 1);
    addRenderedEmbedMarker(view, from);
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    const composing = vi.spyOn(view, 'composing', 'get').mockReturnValue(true);
    try {
      const before = view.state;
      expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key, cancelable: true }), 'editor')).toBe(true);
      expect(view.state).toBe(before);
      expect(undoDepth(view.state)).toBe(0);
    } finally {
      composing.mockRestore();
      view.destroy();
    }
  });

  it('moves past an explicitly selected embed on ArrowRight', () => {
    const doc = '![[image.png]]';
    const view = mount(doc);
    const marker = addRenderedEmbedMarker(view, 0);

    selectRendered(view, 0);

    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: doc.length });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);

    press(view, 'ArrowRight');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(doc.length + 1);
    expect(view.state.doc.toString()).toBe(`${doc}\n`);
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(false);
  });

  it('moves after an explicitly selected embed', () => {
    const embed = '![[note]]';
    const doc = `above\n${embed}\nbelow`;
    const embedFrom = 'above'.length + 1;
    const embedTo = embedFrom + embed.length;
    const view = mount(doc, 'above'.length);
    const marker = addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);

    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: embedFrom, to: embedTo });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);

    press(view, 'ArrowRight');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(embedTo + 1);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('moves before an explicitly selected embed', () => {
    const embed = '![[note]]';
    const doc = `above\n${embed}\nbelow`;
    const embedFrom = 'above'.length + 1;
    const embedTo = embedFrom + embed.length;
    const view = mount(doc, embedTo + 1);
    const marker = addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);

    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: embedFrom, to: embedTo });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);

    press(view, 'ArrowLeft');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(embedFrom - 1);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('keeps the selected embed and moves the caret to a new line below on Enter', () => {
    const embed = '![[image.png]]';
    const doc = `above\n${embed}\nbelow`;
    const embedFrom = 'above\n'.length;
    const view = mount(doc, embedFrom);
    addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);
    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: embedFrom,
      to: embedFrom + embed.length,
    });

    press(view, 'Enter');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(embedFrom + embed.length + 1);
    expect(view.state.doc.toString()).toBe(`above\n${embed}\n\nbelow`);
  });

  it('creates a new line below a selected embed at the end of the document', () => {
    const embed = '![[image.png]]';
    const view = mount(embed);
    addRenderedEmbedMarker(view, 0);
    selectRendered(view, 0);
    press(view, 'Enter');

    expect(view.state.doc.toString()).toBe(`${embed}\n`);
    expect(view.state.selection.main.head).toBe(embed.length + 1);
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
  });

  it('removes the selected embed source with Backspace', () => {
    const embed = '![[image.png]]';
    const doc = `above\n${embed}\nbelow`;
    const embedFrom = 'above\n'.length;
    const view = mount(doc, embedFrom);
    addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);
    press(view, 'Backspace');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.doc.toString()).toBe('above\n\nbelow');
    expect(view.state.selection.main.head).toBe(embedFrom);
  });

  it('removes the selected embed source with Delete', () => {
    const embed = '![[image.png]]';
    const doc = `above\n${embed}\nbelow`;
    const embedFrom = 'above\n'.length;
    const view = mount(doc, embedFrom);
    addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);
    press(view, 'Delete');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.doc.toString()).toBe('above\n\nbelow');
    expect(view.state.selection.main.head).toBe(embedFrom);
  });

  it('does nothing on Shift+Enter while an embed is selected', () => {
    const embed = '![[image.png]]';
    const doc = `above\n${embed}\nbelow`;
    const embedFrom = 'above\n'.length;
    const view = mount(doc, embedFrom);
    const marker = addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);
    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: embedFrom,
      to: embedFrom + embed.length,
    });

    press(view, 'Enter', true);

    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: embedFrom,
      to: embedFrom + embed.length,
    });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('does not arm object selection from a plain ArrowDown caret gesture', () => {
    const doc = 'above\n![[image.png]]\nbelow';
    const embedFrom = 'above\n'.length;
    const view = mount(doc, 'above'.length);
    const marker = addRenderedEmbedMarker(view, embedFrom);
    press(view, 'ArrowDown');
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('does not arm object selection from a plain ArrowUp caret gesture', () => {
    const doc = 'above\n![[image.png]]\nbelow';
    const embedFrom = 'above\n'.length;
    const view = mount(doc, doc.length);
    const marker = addRenderedEmbedMarker(view, embedFrom);
    press(view, 'ArrowUp');
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('moves directly from one selected embed to the next with ArrowDown', () => {
    const first = '![[first]]';
    const second = '![[second]]';
    const doc = `${first}\n${second}`;
    const secondFrom = first.length + 1;
    const view = mount(doc, 0);
    const firstMarker = addRenderedEmbedMarker(view, 0);
    const secondMarker = addRenderedEmbedMarker(view, secondFrom);

    selectRendered(view, 0);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: first.length });

    press(view, 'ArrowDown');

    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: secondFrom,
      to: secondFrom + second.length,
    });
    expect(firstMarker.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(secondMarker.classList.contains('cm-embed-object-selected')).toBe(true);
  });

  it('moves from a selected embed to the visible line above in one ArrowUp press', () => {
    const doc = 'above\n![[note]]\nbelow';
    const embedFrom = 'above\n'.length;
    const view = mount(doc, embedFrom);
    addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);
    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: embedFrom,
      to: embedFrom + '![[note]]'.length,
    });

    press(view, 'ArrowUp');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe('above'.length);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('moves from a selected embed to the visible line below in one ArrowDown press', () => {
    const doc = 'above\n![[note]]\nbelow';
    const embedFrom = 'above\n'.length;
    const embedTo = embedFrom + '![[note]]'.length;
    const view = mount(doc, embedTo);
    addRenderedEmbedMarker(view, embedFrom);

    selectRendered(view, embedFrom);
    expect(view.state.field(embedObjectSelectionField)).not.toBeNull();

    press(view, 'ArrowDown');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(embedTo + 1);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('allows explicit selection of another embed after exiting to editable text', () => {
    const first = '![[first]]';
    const middle = 'editable text';
    const second = '![[second]]';
    const secondFrom = first.length + 1 + middle.length + 1;
    const doc = first + '\n' + middle + '\n' + second;
    const view = mount(doc);
    const firstMarker = addRenderedEmbedMarker(view, 0);
    const secondMarker = addRenderedEmbedMarker(view, secondFrom);

    selectRendered(view, 0);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: first.length });

    press(view, 'ArrowDown');
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(first.length + 1);

    selectRendered(view, secondFrom);
    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: secondFrom,
      to: secondFrom + second.length,
    });
    expect(firstMarker.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(secondMarker.classList.contains('cm-embed-object-selected')).toBe(true);
  });

  it('clears the visual selection when the pointer moves outside this editor', () => {
    const view = mount('![[note]]');
    const marker = addRenderedEmbedMarker(view, 0);
    selectRendered(view, 0);
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);

    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(false);
  });

  it('selects the embed instead of deleting its boundary newline with Backspace', () => {
    const embed = '![[note]]';
    const doc = `${embed}\nbelow`;
    const view = mount(doc, embed.length + 1);
    const marker = addRenderedEmbedMarker(view, 0);

    press(view, 'Backspace');

    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: embed.length });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('selects the embed instead of deleting its boundary newline with Delete', () => {
    const embed = '![[note]]';
    const doc = `above\n${embed}`;
    const embedFrom = 'above\n'.length;
    const view = mount(doc, 'above'.length);
    const marker = addRenderedEmbedMarker(view, embedFrom);

    press(view, 'Delete');

    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: embedFrom,
      to: embedFrom + embed.length,
    });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it.each(['Backspace', 'Delete'])('%s removes a blank line and selects the embed in the deletion direction', key => {
    const first = '![[note]]';
    const second = '![[image.png]]';
    const doc = first + '\n\n' + second;
    const view = mount(doc, first.length + 1);
    addRenderedEmbedMarker(view, 0);
    addRenderedEmbedMarker(view, first.length + 2);
    press(view, key);
    expect(view.state.doc.toString()).toBe(first + '\n' + second);
    const expected = key === 'Backspace'
      ? { from: 0, to: first.length }
      : { from: first.length + 1, to: view.state.doc.length };
    expect(view.state.field(embedObjectSelectionField)).toEqual(expected);
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
    undo(view);
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
    redo(view);
    expect(view.state.doc.toString()).toBe(first + '\n' + second);
  });

  it.each([
    { key: 'Backspace', doc: '![[note]]\n', anchor: 10, from: 0, expected: '![[note]]' },
    { key: 'Delete', doc: '\n![[note]]', anchor: 0, from: 1, expected: '![[note]]' },
    { key: 'Backspace', doc: '![[note]]\n  \ntext', anchor: 10, from: 0, expected: '![[note]]\ntext' },
    { key: 'Delete', doc: 'text\n  \n![[note]]', anchor: 7, from: 8, expected: 'text\n![[note]]' },
  ])('$key removes a blank or whitespace-only line beside an embed: $doc', ({ key, doc, anchor, from, expected }) => {
    const view = mount(doc, anchor);
    addRenderedEmbedMarker(view, from);
    press(view, key);
    expect(view.state.doc.toString()).toBe(expected);
    const selectedFrom = expected.indexOf('![[note]]');
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: selectedFrom, to: selectedFrom + '![[note]]'.length });
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
  });

  it('Escape clears object selection without editing the Markdown', () => {
    const doc = '![[image.png]]';
    const view = mount(doc);
    addRenderedEmbedMarker(view, 0);

    selectRendered(view, 0);
    press(view, 'Escape');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.doc.toString()).toBe(doc);
  });

  it('does not intercept ordinary text navigation or embeds without a rendered widget', () => {
    const view = mount('plain text');
    view.dispatch({ selection: { anchor: 0 } });
    press(view, 'ArrowRight');
    expect(view.state.selection.main.head).toBe(1);

    const embedView = mount('![[image.png]]');
    press(embedView, 'ArrowRight');
    expect(embedView.state.field(embedObjectSelectionField)).toBeNull();
    expect(embedView.state.selection.main.head).toBe(1);
  });

  it('does not intercept navigation in read-only embedded editors', () => {
    const doc = '![[image.png]]';
    const view = mount(doc, 0, true);
    addRenderedEmbedMarker(view, 0);

    press(view, 'ArrowRight');

    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.selection.main.head).toBe(1);
  });
});

describe('exact fallback admission', () => {
  it('rejects stale and partial source ranges without arming commands', () => {
    const source = '![[note]]';
    const view = mount(source);
    selectEmbedObject(view, 0, source.length - 1);
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    view.dispatch({ effects: embedObjectSelectionChanged.of({ from: 1, to: source.length }) });
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    view.destroy();
  });

  it('rejects a batch with invalid member provenance', () => {
    const source = '![[note]]\nplain';
    const view = mount(source);
    view.dispatch({ effects: selectInsertedEmbeds([{ from: 0, to: 9 }, { from: 10, to: source.length }]) });
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(view.state.doc.toString()).toBe(source);
    view.destroy();
  });

  it('paints an admitted effect and its cancellation without a caller or measurement', () => {
    const source = '![[note]]';
    const view = mount(source);
    const marker = addRenderedEmbedMarker(view, 0);
    view.dispatch({ effects: selectInsertedEmbeds([{ from: 0, to: source.length }]) });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
    view.dispatch({ effects: embedObjectSelectionChanged.of(null) });
    expect(marker.classList.contains('cm-embed-object-selected')).toBe(false);
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(false);
    view.destroy();
  });

  it('does not admit an insertion effect in read-only mode', () => {
    const source = '![[note]]';
    const view = mount(source, 0, true);
    view.dispatch({ effects: selectInsertedEmbeds([{ from: 0, to: source.length }]) });
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    view.destroy();
  });
});

describe('batch object selection', () => {
  it('highlights both inserted objects and Enter creates a line below the last', () => {
    const first = '![[a.png]]';
    const second = '![[b.pdf]]';
    const doc = first + '\n' + second;
    const view = mount(doc, doc.length);
    const a = addRenderedEmbedMarker(view, 0);
    const b = addRenderedEmbedMarker(view, first.length + 1);
    view.dispatch({ effects: selectInsertedEmbeds([{ from: 0, to: first.length }, { from: first.length + 1, to: doc.length }]) });
    syncEmbedObjectSelection(view);
    expect(a.classList.contains('cm-embed-object-selected')).toBe(true);
    expect(b.classList.contains('cm-embed-object-selected')).toBe(true);
    press(view, 'Enter');
    expect(view.state.doc.toString()).toBe(doc + '\n');
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
  });

  it('deletes only the selected embeds when other text is between them', () => {
    const first = '![[a.png]]';
    const gap = '\nkeep this\n';
    const second = '![[b.pdf]]';
    const doc = first + gap + second;
    const view = mount(doc);
    view.dispatch({ effects: selectInsertedEmbeds([{ from: 0, to: first.length }, { from: first.length + gap.length, to: doc.length }]) });
    press(view, 'Delete');
    expect(view.state.doc.toString()).toBe(gap);
  });
});
