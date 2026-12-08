import { createElement, useEffect, useRef, useState } from 'react';
import type { Application } from '@core/application/Application';
import { useToast } from '@components/toast/ToastProvider';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';

const APPEARANCE_DELAY_MS = 1200;

/** Offer a persistent recovery Toast only for the open affected folder. */
export function useMisplacedContentToast(
  application: Application,
  folderId: string | undefined,
  kind: 'note' | 'asset',
  assetsRoot: boolean
): void {
  const toast = useToast();
  const movingRef = useRef(false);
  const appearance = useRef<{
    application: Application;
    folderId: string;
    kind: 'note' | 'asset';
    assetsRoot: boolean;
    showAt: number;
  } | null>(null);
  const [moving, setMoving] = useState(false);
  const selector = application.membershipSelector;
  const count = !folderId ? 0 : kind === 'note'
    ? selector.countMisplacedAssetNotes(folderId)
    : selector.countMisplacedWorkspaceAssets(folderId);

  useEffect(() => {
    if (!folderId || count === 0) {
      appearance.current = null;
      return;
    }
    // One delay for a continuous visit with misplaced content. Count and
    // moving-state changes use the original deadline, not a new delay.
    const previous = appearance.current;
    const showAt = previous && previous.application === application &&
      previous.folderId === folderId && previous.kind === kind && previous.assetsRoot === assetsRoot
      ? previous.showAt
      : Date.now() + APPEARANCE_DELAY_MS;
    appearance.current = { application, folderId, kind, assetsRoot, showAt };
    const destination = kind === 'note' ? 'Inbox' : 'Assets';
    let active = true;
    let handle: number | null = null;
    const show = () => {
      if (!active) return;
      handle = toast.show({
        position: 'bottom-right',
        isDismissable: false,
        title: `${count} ${kind}${count === 1 ? '' : 's'} found in ${assetsRoot ? 'Assets' : 'this folder'}`,
        actions: (_dismiss, size) => createElement(Button, {
          size,
          variant: 'primary',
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
    };
    const remaining = showAt - Date.now();
    const timer = remaining > 0 ? window.setTimeout(show, remaining) : undefined;
    if (timer === undefined) show();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      if (handle !== null) toast.dismiss(handle);
    };
  }, [application, toast, folderId, kind, assetsRoot, count, moving]);
}
