import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';

export type AssetPasteRefusal = 'closed' | 'readOnly' | 'targetChanged' | 'rejected';

/** Target-affecting updates invalidate a lease even when a selection
 * moves away and back or a lock is subsequently lifted. */
class AssetPasteLifetime {
  revision = 0;
  destroyed = false;
  update(update: ViewUpdate): void {
    for (const tr of update.transactions) {
      if (tr.docChanged || !tr.startState.selection.eq(tr.state.selection) ||
          tr.startState.readOnly !== tr.state.readOnly ||
          tr.startState.facet(EditorView.editable) !== tr.state.facet(EditorView.editable) ||
          inSemanticBlockMode(tr.startState) !== inSemanticBlockMode(tr.state)) this.revision++;
    }
  }
  destroy(): void { this.destroyed = true; }
}

export const assetPasteLifetime = ViewPlugin.fromClass(AssetPasteLifetime);
export interface AssetPasteTarget {
  readonly from: number;
  readonly to: number;
  refusal(): AssetPasteRefusal | null;
}

/** Lease belongs to the original root view and selection revision.
 * PageHost's keyed page remount also invalidates the lease. */
export function captureAssetPasteTarget(view: EditorView): AssetPasteTarget | null {
  const owner = view.plugin(assetPasteLifetime);
  if (!owner || owner.destroyed || !view.dom.isConnected || view.composing ||
      view.state.readOnly || !view.state.facet(EditorView.editable) ||
      view.state.selection.ranges.length !== 1 || inSemanticBlockMode(view.state)) return null;
  const revision = owner.revision;
  const { from, to } = view.state.selection.main;
  return {
    from, to,
    refusal() {
      if (!view.dom.isConnected) return 'closed';
      if (view.state.readOnly || !view.state.facet(EditorView.editable)) return 'readOnly';
      if (owner.destroyed || view.plugin(assetPasteLifetime) !== owner ||
          owner.revision !== revision || view.composing) return 'targetChanged';
      return null;
    },
  };
}
