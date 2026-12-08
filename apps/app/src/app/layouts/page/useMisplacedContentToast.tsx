import { useEffect, useId, useRef, useState } from 'react';
import type { Application } from '@core/application/Application';
import { getSystemLocationPresentation } from '@core/presentation/systemPresentation';
import { Button } from '@components/button/Button';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { useToast } from '@components/toast/ToastProvider';
import { AppIcon } from '@shared/icon';
import { buildMoveDestinationItems } from '@features/notes/helpers/buildMoveDestinationItems';
import './MisplacedContentToast.css';

type Kind = 'note' | 'asset';
const DEFAULT_DESTINATION = '__misplaced-recovery-default__';

// In-memory only, across navigation and Space switches. No retrigger policy yet.
const deferredFolders = new Set<string>();

function destinationItems(application: Application, kind: Kind): PickerListItem[] {
  const selector = application.membershipSelector;
  const location = getSystemLocationPresentation(kind === 'note' ? 'inbox' : 'assets');
  const root = kind === 'note' ? selector.getInboxFolder() : selector.getAssetsStorageFolder();
  const items = buildMoveDestinationItems(selector, undefined, kind === 'note' ? 'workspace' : 'assets')
    .filter(item => selector.isMisplacedRecoveryDestination(item.id, kind));
  // Keep the default available even before its physical folder exists. The
  // recovery operation creates it lazily only when Move is actually pressed.
  const existing = items.find(item => item.id === root?.id);
  const defaultItem: PickerListItem = existing
    ? { ...existing, id: DEFAULT_DESTINATION }
    : { id: DEFAULT_DESTINATION, title: location.label, icon: location.icon, isRoot: true, level: 0, parentId: null };
  return [defaultItem, ...items.filter(item => item.id !== root?.id)];
}

function DestinationField({ items, selectedId, disabled, onSelect }: {
  items: PickerListItem[];
  selectedId: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const fieldId = useId();
  const selected = items.find(item => item.id === selectedId);
  const path = selected ? [...(selected.ancestors ?? []).map(ancestor => ancestor.title), selected.title].join(' / ') : 'Select folder';

  return (
    <div className="misplaced-recovery-field">
      <label htmlFor={fieldId}>Move to</label>
      <Button
        ref={anchorRef}
        id={fieldId}
        className="misplaced-recovery-field__trigger"
        variant="outline"
        size="large"
        disabled={disabled}
        isActive={open}
        aria-label={`Move to: ${path}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        leading={<AppIcon icon={selected?.icon ?? 'folder'} emoji={selected?.emoji} iconImage={selected?.iconImage} />}
        trailing={<AppIcon icon="caretDown" size={12} />}
        onClick={() => setOpen(value => !value)}
      >
        <span className="misplaced-recovery-field__value" title={path}>{path}</span>
      </Button>
      <MoveDestinationPicker
        anchorRef={anchorRef}
        open={open && !disabled}
        onClose={() => setOpen(false)}
        items={items}
        side="top"
        alignment="end"
        aboveToast
        onSelect={id => {
          if (id !== null) onSelect(id);
          setOpen(false);
        }}
      />
    </div>
  );
}

/** Own exactly one contextual notice for the currently open affected folder.
 * Selection and move state live with the owner, not the floating Toast. */
export function useMisplacedContentToast(application: Application, folderId: string | undefined, kind: Kind, assetsRoot: boolean): void {
  const toast = useToast();
  const scope = folderId ? JSON.stringify([application.vault.root, folderId, kind]) : undefined;
  const [selection, setSelection] = useState<{ scope: string | undefined; id: string }>({ scope, id: DEFAULT_DESTINATION });
  if (selection.scope !== scope) setSelection({ scope, id: DEFAULT_DESTINATION });
  const selectedId = selection.scope === scope ? selection.id : DEFAULT_DESTINATION;
  const [moving, setMoving] = useState(false);
  const movingRef = useRef(false);
  const [, setDeferredRevision] = useState(0);
  const deferred = scope !== undefined && deferredFolders.has(scope);
  const selector = application.membershipSelector;
  const count = !folderId || deferred ? 0 : kind === 'note'
    ? selector.countMisplacedAssetNotes(folderId)
    : selector.countMisplacedWorkspaceAssets(folderId);
  // PageHost is re-rendered by the vault subscription. Compare the picker
  // data by value, not array identity, so unrelated edits do not recreate the Toast.
  const itemsKey = count > 0 ? JSON.stringify(destinationItems(application, kind)) : '[]';

  useEffect(() => {
    if (!scope || !folderId || count === 0 || deferred) return;
    const items = JSON.parse(itemsKey) as PickerListItem[];
    const selected = items.find(item => item.id === selectedId);
    let active = true;
    let handle: number | null = null;
    const move = async () => {
      if (!active || movingRef.current || !selected) return;
      movingRef.current = true;
      setMoving(true);
      const destination = selected.id === DEFAULT_DESTINATION ? undefined : selected.id;
      try {
        const result = await application.recoverMisplacedContent(folderId, kind, false, destination);
        if (result.failed) toast.fail(`Couldn’t move ${result.failed} ${kind}${result.failed === 1 ? '' : 's'} to ${selected.title}`, result.errors);
      } catch (error) {
        toast.fail(`Couldn’t move ${kind === 'note' ? 'notes' : 'assets'} to ${selected.title}`, error);
      } finally {
        movingRef.current = false;
        setMoving(false);
      }
    };
    const later = () => {
      if (!active || movingRef.current) return;
      deferredFolders.add(scope);
      if (handle !== null) toast.dismiss(handle);
      setDeferredRevision(value => value + 1);
    };
    handle = toast.show({
      title: `${count} ${kind}${count === 1 ? '' : 's'} found in ${assetsRoot ? 'Assets' : 'this folder'}`,
      type: 'neutral',
      position: 'bottom-right',
      layout: 'vertical',
      hasFooterDivider: true,
      isDismissable: false,
      children: <DestinationField key={scope} items={items} selectedId={selectedId} disabled={moving} onSelect={id => {
        if (active && !movingRef.current) setSelection({ scope, id });
      }} />,
      actions: (_dismiss, size) => (
        <>
          <Button size={size} variant="ghost" disabled={moving} onClick={later}>Later</Button>
          <Button size={size} variant="outline" leading={<AppIcon icon="arrowDownRight" />} disabled={moving || !selected} onClick={() => void move()}>Move</Button>
        </>
      ),
    });
    return () => {
      active = false;
      if (handle !== null) toast.dismiss(handle);
    };
  }, [application, toast, scope, folderId, kind, assetsRoot, count, deferred, itemsKey, selectedId, moving]);
}
