import { createElement, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Application } from '@core/application/Application';
import { useToast } from '@components/toast/ToastProvider';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import { buildMoveDestinationItems } from '@features/notes/helpers/buildMoveDestinationItems';
import { getSystemLocationPresentation } from '@core/presentation/systemPresentation';

const DEFAULT_DESTINATION = '__recovery-default__';

interface RecoveryScope {
  application: Application;
  folderId: string;
  kind: 'note' | 'asset';
  assetsRoot: boolean;
}

/** Offer a persistent recovery Toast only for the open affected folder.
 * The picker owns the interaction while open, so no Toast competes with it.
 */
export function useMisplacedContentToast(
  application: Application,
  folderId: string | undefined,
  kind: 'note' | 'asset',
  assetsRoot: boolean
): ReactNode {
  const toast = useToast();
  const movingRef = useRef(false);
  const [moving, setMoving] = useState(false);
  const [picker, setPicker] = useState<RecoveryScope | null>(null);
  const selector = application.membershipSelector;
  const count = !folderId ? 0 : kind === 'note'
    ? selector.countMisplacedAssetNotes(folderId)
    : selector.countMisplacedWorkspaceAssets(folderId);
  const pickerOpen = picker !== null && picker.application === application &&
    picker.folderId === folderId && picker.kind === kind && picker.assetsRoot === assetsRoot && count > 0;
  if (picker !== null && !pickerOpen) setPicker(null);

  useEffect(() => {
    if (!folderId || count === 0 || pickerOpen || moving) return;
    let active = true;
    const handle = toast.show({
      position: 'bottom-right',
      isDismissable: false,
      title: `${count} ${kind}${count === 1 ? '' : 's'} found in ${assetsRoot ? 'Assets' : 'this folder'}`,
      actions: (_dismiss, size) => createElement(Button, {
        size,
        variant: 'primary',
        leading: createElement(AppIcon, { icon: 'arrowDownRight' }),
        onClick: () => {
          if (!active || movingRef.current) return;
          active = false;
          if (handle !== null) toast.dismiss(handle);
          setPicker({ application, folderId, kind, assetsRoot });
        },
      }, 'Move to'),
    });
    return () => {
      if (!active) return;
      active = false;
      if (handle !== null) toast.dismiss(handle);
    };
  }, [application, toast, folderId, kind, assetsRoot, count, pickerOpen, moving]);

  if (!pickerOpen || !folderId) return null;
  const defaultLocation = kind === 'note' ? 'inbox' : 'assets';
  const defaultFolder = kind === 'note' ? selector.getInboxFolder() : selector.getAssetsStorageFolder();
  const items = buildMoveDestinationItems(selector, undefined, kind === 'note' ? 'workspace' : 'assets')
    .filter(item => selector.isMisplacedRecoveryDestination(item.id, kind));
  // The default destination is available even before its managed folder has
  // been created. Only choosing it triggers the existing lazy creation path.
  if (!defaultFolder) {
    const { label, icon } = getSystemLocationPresentation(defaultLocation);
    items.unshift({ id: DEFAULT_DESTINATION, title: label, icon, isRoot: true, level: 0, parentId: null });
  }
  return createElement(MoveDestinationPicker, {
    open: true,
    autoHighlightFirst: false,
    items,
    onClose: () => setPicker(null),
    onSelect: (id: string | null) => {
      if (id === null || movingRef.current) return;
      const item = items.find(candidate => candidate.id === id);
      if (!item) return;
      movingRef.current = true;
      setMoving(true);
      setPicker(null);
      const destinationFolderId = id === DEFAULT_DESTINATION ? undefined : id;
      void (async () => {
        try {
          const result = await application.recoverMisplacedContent(folderId, kind, false, destinationFolderId);
          if (result.failed) {
            toast.fail(`Couldn’t move ${result.failed} ${kind}${result.failed === 1 ? '' : 's'} to ${item.title}`, result.errors);
          }
        } catch (error) {
          toast.fail(`Couldn’t move ${kind === 'note' ? 'notes' : 'assets'} to ${item.title}`, error);
        } finally {
          movingRef.current = false;
          setMoving(false);
        }
      })();
    },
  });
}
