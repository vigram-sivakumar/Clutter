// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { completionStatus, currentCompletions, startCompletion, setSelectedCompletion } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo, isolateHistory } from '@codemirror/commands';
import { semanticCompletionExtensions } from '../completion';
import { markdownLanguageExtension } from '../markdownLanguage';
import { markdownIndentKeymap } from '../indent/markdownIndentKeymap';
import { embedObjectSelectionField } from '../embed/embedObjectSelection';
import { embedCompletionHistory } from '../embed/insertedEmbedEffects';
import { imageUiStateField, getImageUiState } from '../image/imageUiState';
import { structuralBlockNormalization } from '../block-ownership/structuralNormalization';
import type { WikiLinkSuggestion } from '../wikilink/wikiLinkSuggestion';

const project = { kind: 'page' as const, path: 'Work/Projects', title: 'Projects', breadcrumb: 'Work' };
const other = { kind: 'page' as const, path: 'Work/Other', title: 'Other', breadcrumb: 'Work' };
const headings = [{ kind: 'heading' as const, heading: 'Setup', level: 1 }, { kind: 'heading' as const, heading: 'Requirements', level: 2 }];
const views: EditorView[] = [];
afterEach(() => {
  views.splice(0).forEach(view => { const parent = view.dom.parentElement; view.destroy(); parent?.remove(); });
});

function mount(doc: string, pos = doc.length, wiki: WikiLinkSuggestion[] = [project, other], readOnly = false) {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = new EditorView({ parent, state: EditorState.create({
    doc, selection: { anchor: pos }, extensions: [
      EditorState.readOnly.of(readOnly), history(), markdownLanguageExtension(),
      embedObjectSelectionField, imageUiStateField, embedCompletionHistory, structuralBlockNormalization(), markdownIndentKeymap(),
      semanticCompletionExtensions({
        getWikiLinkSuggestions: () => query => wiki.filter(item => !query.includes('/') || item.path.startsWith(query)),
        getEmbedSuggestions: () => () => [project, other],
        getHeadingSuggestions: () => (path, query) => path === project.path ? headings.filter(h => h.heading.toLowerCase().includes(query.toLowerCase())) : [],
        getTagSuggestions: () => () => ['Design', 'Development'],
      }),
    ],
  }) });
  views.push(view);
  return view;
}
function press(view: EditorView, key: string, shiftKey = false) {
  return !view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
}
function type(view: EditorView, insert: string) {
  view.dispatch({ ...view.state.replaceSelection(insert), userEvent: 'input.type', annotations: isolateHistory.of('full') });
}
async function ready(view: EditorView, label: string) {
  await vi.waitFor(() => {
    expect(completionStatus(view.state)).toBe('active');
    expect(currentCompletions(view.state).map(c => c.label)).toContain(label);
  }, { timeout: 2000 });
  await new Promise<void>(resolve => setTimeout(resolve, 100));
  const index = currentCompletions(view.state).findIndex(c => c.label === label);
  expect(index).toBeGreaterThanOrEqual(0);
  view.dispatch({ effects: setSelectedCompletion(index) });
}
describe('shared Tab acceptance', () => {
  it.each(['[[', '![['])('%s accepts the target then the heading without leaving raw source', async opener => {
    const view = mount('x ' + opener + 'pr');
    startCompletion(view);
    await ready(view, 'Projects');
    expect(press(view, 'Tab')).toBe(true);
    const prefix = opener === '![[' ? 'x\n' : 'x ';
    const initial = prefix + opener + 'Work/Projects]]';
    expect(view.state.doc.toString()).toBe(initial);
    expect(view.state.selection.main.head).toBe(initial.length - 2);
    expect(completionStatus(view.state)).toBeNull();
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    if (opener === '![[') expect(getImageUiState(view.state, prefix.length).pendingFirstLeave).toBe(true);
    type(view, '#');
    await ready(view, 'Requirements');
    expect(press(view, 'Tab')).toBe(true);
    const completed = prefix + opener + 'Work/Projects#Requirements]]';
    expect(view.state.doc.toString()).toBe(completed);
    expect(view.state.selection.main.head).toBe(completed.length - 2);
    expect(completionStatus(view.state)).toBeNull();
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    if (opener === '![[') expect(getImageUiState(view.state, prefix.length).pendingFirstLeave).toBe(true);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(prefix + opener + 'Work/Projects#]]');
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(completed);
    if (opener === '![[') expect(getImageUiState(view.state, prefix.length).pendingFirstLeave).toBe(true);
  });

  it('keeps a matched WikiLink alias, with the caret before its separator', async () => {
    const view = mount('[[pr]]', 4, [{ ...project, alias: 'Planning' }]);
    startCompletion(view);
    await ready(view, 'Projects (Planning)');
    expect(press(view, 'Tab')).toBe(true);
    expect(view.state.doc.toString()).toBe('[[Work/Projects|Planning]]');
    expect(view.state.selection.main.head).toBe('[[Work/Projects'.length);
  });

  it('keeps the existing alias on heading completion and treats the display name as free text', async () => {
    const doc = '[[Work/Projects#Req|Custom]]';
    const view = mount(doc, doc.indexOf('|'));
    startCompletion(view);
    await ready(view, 'Requirements');
    expect(press(view, 'Tab')).toBe(true);
    expect(view.state.doc.toString()).toBe('[[Work/Projects#Requirements|Custom]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.toString().indexOf('|'));
    view.dispatch({ selection: { anchor: view.state.doc.length - 2 } });
    type(view, ' #des');
    startCompletion(view);
    await vi.waitFor(() => expect(completionStatus(view.state)).toBeNull());
    expect(currentCompletions(view.state)).toHaveLength(0);
    type(view, ' @tom');
    startCompletion(view);
    await vi.waitFor(() => expect(completionStatus(view.state)).toBeNull());
    expect(view.state.doc.toString()).toContain('|Custom #des @tom]]');
  });

  it.each([['#de', '#Development', /^#Development $/], ['@tom', 'Tomorrow', /^@\d{4}-\d{2}-\d{2} $/]] as const)(
    'accepts %s using the existing flat-token insertion', async (query, label, expected) => {
      const view = mount(query);
      startCompletion(view);
      await ready(view, label);
      expect(press(view, 'Tab')).toBe(true);
      expect(view.state.doc.toString()).toMatch(expected);
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
      expect(completionStatus(view.state)).toBeNull();
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(query);
      expect(redo(view)).toBe(true);
      expect(view.state.doc.toString()).toMatch(expected);
    }
  );

  it('accepts Create exactly once without navigating', async () => {
    const create = vi.fn();
    const view = mount('[[New', 5, [{ kind: 'create', path: 'New', create }]);
    startCompletion(view);
    await ready(view, 'Create “New”');
    expect(press(view, 'Tab')).toBe(true);
    expect(view.state.doc.toString()).toBe('[[New]]');
    expect(view.state.selection.main.head).toBe(5);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('preserves standalone prose when Tab has no eligible destination and no popup is active', () => {
    const view = mount('ordinary');
    press(view, 'Tab');
    expect(view.state.doc.toString()).toBe('ordinary');
    press(view, 'Tab', true);
    expect(view.state.doc.toString()).toBe('ordinary');
  });

  it('keeps Enter acceptance unchanged after progressive target completion', async () => {
    const view = mount('![[pr');
    startCompletion(view);
    await ready(view, 'Projects');
    press(view, 'Tab');
    type(view, '#');
    await ready(view, 'Setup');
    expect(press(view, 'Enter')).toBe(true);
    expect(view.state.doc.toString()).toBe('![[Work/Projects#Setup]]');
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
    expect(getImageUiState(view.state, 0).pendingFirstLeave).toBe(false);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('![[Work/Projects#]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length - 2);
    expect(getImageUiState(view.state, 0).pendingFirstLeave).toBe(true);
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('![[Work/Projects#Setup]]');
    expect(getImageUiState(view.state, 0).pendingFirstLeave).toBe(false);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: view.state.doc.length });
  });
});

describe('progressive folder acceptance', () => {
  it('Tab continues into the selected folder immediately, without retyping the slash', async () => {
    const folder: WikiLinkSuggestion = { kind: 'folder', path: 'Work/', title: 'Work', breadcrumb: null };
    const view = mount('[[Wo', 4, [folder, project, other]);
    startCompletion(view);
    await ready(view, 'Work');
    expect(press(view, 'Tab')).toBe(true);
    expect(view.state.doc.toString()).toBe('[[Work/]]');
    expect(view.state.selection.main.head).toBe('[[Work/'.length);
    await ready(view, 'Projects');
    expect(currentCompletions(view.state).map(option => option.label)).toContain('Other');
  });
});
