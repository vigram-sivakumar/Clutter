import { Facet } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { MenuPoint } from '@components/menu/MenuAnchor';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { attachMediaContextMenu } from './mediaContextMenu';
import { liveMediaActionSource } from './mediaPresentationCommit';
import { focusEditorIfNeeded } from '../editorFocus';
import { REMOVE_BLOCK_ACTION, CONVERT_NOTE_EMBED_ACTION } from '../blockActionItems';

/** Renderer-supplied capabilities. Recovery, source editing and removal
 * remain with their existing occurrence owners. The menu is only a trigger. */
export interface InvalidEmbedActions {
  readonly editLabel: string;
  readonly onEdit: () => void;
  readonly onRemove: () => void;
  readonly onRetry?: () => void;
  readonly onCreate?: () => void;
  readonly canCreate?: () => boolean;
  readonly onConvert?: () => void;
}

export interface InvalidEmbedMenuRequest {
  readonly anchor: HTMLElement;
  readonly point?: MenuPoint;
  readonly items: readonly OverflowMenuItemConfig[];
  readonly select: (id: string) => void;
}

/** Only the interactive root host installs this callback. Passive
 * projections need no menu owner or React dependency. */
export const invalidEmbedMenuOpener = Facet.define<(request: InvalidEmbedMenuRequest) => void>();

export function bindInvalidEmbedMenu(view: EditorView, container: HTMLElement, trigger: HTMLElement, actions: InvalidEmbedActions) {
  const available = () => !view.state.readOnly && view.state.facet(EditorView.editable) && !view.composing &&
    view.state.facet(invalidEmbedMenuOpener).length > 0;
  const open = (point?: MenuPoint) => {
    const source = liveMediaActionSource(view, trigger);
    const opener = view.state.facet(invalidEmbedMenuOpener)[0];
    if (!available() || !opener || !source || source.widget !== container) return;
    const entries: { item: OverflowMenuItemConfig; run: () => void }[] = [];
    if (actions.onRetry) entries.push({ item: { id: 'retry', label: 'Retry', icon: 'refresh' }, run: actions.onRetry });
    if (actions.onCreate && (actions.canCreate?.() ?? true)) entries.push({ item: { id: 'create-note', label: 'Create note', icon: 'plus' }, run: actions.onCreate });
    entries.push({ item: { id: 'edit-source', label: actions.editLabel, icon: 'edit' }, run: actions.onEdit });
    if (actions.onConvert) entries.push({ item: CONVERT_NOTE_EMBED_ACTION, run: actions.onConvert });
    entries.push({ item: { ...REMOVE_BLOCK_ACTION, separatorBefore: entries.length > 0 }, run: actions.onRemove });
    opener({ anchor: trigger, point, items: entries.map(entry => entry.item), select: id => {
      const current = liveMediaActionSource(view, trigger);
      if (!available() || !current || current.widget !== source.widget ||
          current.kind !== source.kind || current.from !== source.from || current.to !== source.to ||
          current.source !== source.source) return;
      const entry = entries.find(entry => entry.item.id === id);
      if (!entry) return;
      entry.run();
      if (id === 'edit-source' && actions.editLabel === 'Edit source' && !view.state.readOnly) focusEditorIfNeeded(view);
    } });
  };
  attachMediaContextMenu(container, view, trigger, () => ({
    from: Number(container.dataset.blockRangeFrom), to: Number(container.dataset.blockRangeTo),
  }), available, open);
  return open;
}
