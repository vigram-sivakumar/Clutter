import { ensureSyntaxTree } from '@codemirror/language';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { projectableTableSnapshot, type TableSnapshot } from '../table-engine/tableModel';
import { TableProjection } from '../table-engine/tableProjection';
import { refreshInlinePresentation } from '../highlight/refreshEditorPresentation';
import { tableDeletionSelectionField } from './tableDeletionSelection';
import type { OnTableHandleMenuChange } from './tableHandleMenuSync';
import { findAllTables, tableIntersectsSelectionRange } from './tableGeometry';
import { getRevealState } from '../highlight/editorRevealHighlight';

function isSelected(state: EditorState, snapshot: TableSnapshot, editable: boolean): boolean {
  return (editable && state.field(tableDeletionSelectionField, false) === snapshot.from) ||
    state.selection.ranges.some(range => tableIntersectsSelectionRange(range, snapshot));
}

function buildDecorations(state: EditorState, editable: boolean, onMenu: () => OnTableHandleMenuChange | undefined, presentationRefresh?: object): DecorationSet {
  // Block replacements must cover the complete document, including tables
  // outside the viewport after history or a structural edit.
  const source = state.doc.toString();
  const tree = ensureSyntaxTree(state, state.doc.length, 5000) ?? sharedMarkdownParser.parse(source);
  const ranges: Range<Decoration>[] = [];
  for (const table of findAllTables(state, tree)) {
    const snapshot = projectableTableSnapshot(source, table.node);
    if (!snapshot) continue;
    const selected = isSelected(state, snapshot, editable);
    ranges.push(Decoration.replace({
      widget: new TableProjection(snapshot, selected, editable, onMenu, presentationRefresh, getRevealState(state)),
      block: true,
    }).range(table.from, snapshot.to));
  }
  return Decoration.set(ranges, true);
}

/** Reuse the validated full-document snapshots on presentation-only
 * changes. Unaffected widgets and the entire RangeSet when nothing
 * changed retain identity. There is no second table state or parser. */
function updatePresentation(value: DecorationSet, state: EditorState, editable: boolean,
  onMenu: () => OnTableHandleMenuChange | undefined, refresh: boolean): DecorationSet {
  const reveal = getRevealState(state);
  const refreshToken = refresh ? {} : undefined;
  const ranges: Range<Decoration>[] = [];
  let changed = false;
  for (let cursor = value.iter(); cursor.value; cursor.next()) {
    const decoration = cursor.value;
    const previous = decoration.spec.widget as TableProjection;
    const selected = isSelected(state, previous.snapshot, editable);
    if (selected === previous.selected && reveal === previous.reveal && !refresh) {
      ranges.push(decoration.range(cursor.from, cursor.to));
      continue;
    }
    changed = true;
    ranges.push(Decoration.replace({
      widget: new TableProjection(previous.snapshot, selected, editable, onMenu,
        refreshToken ?? previous.presentationRefresh, reveal),
      block: true,
    }).range(cursor.from, cursor.to));
  }
  return changed ? Decoration.set(ranges, true) : value;
}

/** Single projection for both editable notes and read-only note embeds. */
export function tableWidgetDecoration(
  editable = false,
  onMenu: () => OnTableHandleMenuChange | undefined = () => undefined,
): Extension {
  return StateField.define<DecorationSet>({
    create: state => buildDecorations(state, editable, onMenu),
    update(value, tr) {
      const refresh = tr.effects.some(effect => effect.is(refreshInlinePresentation));
      if (tr.docChanged) return buildDecorations(tr.state, editable, onMenu, refresh ? {} : undefined);
      const armChanged = editable &&
        tr.startState.field(tableDeletionSelectionField, false) !== tr.state.field(tableDeletionSelectionField, false);
      return refresh || !tr.startState.selection.eq(tr.state.selection) || armChanged ||
        getRevealState(tr.startState) !== getRevealState(tr.state)
        ? updatePresentation(value, tr.state, editable, onMenu, refresh) : value;
    },
    provide: field => [
      EditorView.decorations.from(field),
      ...(editable ? [EditorView.atomicRanges.of(view => view.state.field(field))] : []),
    ],
  });
}
