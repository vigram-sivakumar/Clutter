import { createElement, useEffect, useRef, useState } from 'react';
import type { Application } from '@core/application/Application';
import { useToast } from '@components/toast/ToastProvider';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';

/** Offer a persistent recovery Toast only for the open affected folder. */
export function useMisplacedContentToast(
  application: Application,
  folderId: string | undefined,
  kind: 'note' | 'asset',
  assetsRoot: boolean
): void {
  const toast = useToast();
  const movingRef = useRef(false);
  const [moving, setMoving] = useState(false);
  const selector = application.membershipSelector;
  const count = !folderId ? 0 : kind === 'note'
    ? selector.countMisplacedAssetNotes(folderId)
    : selector.countMisplacedWorkspaceAssets(folderId);

  useEffect(() => {
    if (!folderId || count === 0) return;
    const destination = kind === 'note' ? 'Inbox' : 'Assets';
    let active = true;
    const handle = toast.show({
      position: 'bottom-right',
      isDismissable: false,
      title: `${count} ${kind}${count === 1 ? '' : 's'} found in ${assetsRoot ? 'Assets' : 'this folder'}`,
      actions: (_dismiss, size) => createElement(Button, {
        size,
        variant: 'filled',
        leading: createElement(AppIcon, { icon: 'arrowDownRight' }),
        disabled: moving,
        onClick: () => {
          if (!active || movingRef.current) return;
          movingRef.current = true;
          setMoving(true);
          void (async () => {
            try {
              const result = await application.recoverMisplacedContent(folderId, kind);
              if (result.failed) {
                toast.fail(`Couldn’t move ${result.failed} ${kind}${result.failed === 1 ? '' : 's'} to ${destination}`, result.errors);
              }
            } catch (error) {
              toast.fail(`Couldn’t move ${kind === 'note' ? 'notes' : 'assets'} to ${destination}`, error);
            } finally {
              movingRef.current = false;
              setMoving(false);
            }
          })();
        },
      }, `Move to ${destination}`),
    });
    return () => {
      active = false;
      if (handle !== null) toast.dismiss(handle);
    };
  }, [application, toast, folderId, kind, assetsRoot, count, moving]);
}
