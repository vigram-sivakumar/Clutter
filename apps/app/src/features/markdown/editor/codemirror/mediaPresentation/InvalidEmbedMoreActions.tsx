import { useRef } from 'react';
import { BlockMenuOverlay, type BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { OverflowMenuBody } from '@components/menu/OverflowMenu';
import type { InvalidEmbedMenuRequest } from './invalidEmbedMenu';

export function InvalidEmbedMoreActions({ anchor, request, onClose }: {
  anchor: BlockMenuAnchor | null;
  request: InvalidEmbedMenuRequest | null;
  onClose: () => void;
}) {
  const suppressReturnFocusRef = useRef(false);
  return (
    <BlockMenuOverlay anchor={anchor} onClose={onClose} suppressReturnFocusRef={suppressReturnFocusRef}>
      <OverflowMenuBody items={request?.items ?? []} size="small" onSelect={id => request?.select(id)}
        onOpenChange={open => { if (!open) onClose(); }} suppressReturnFocusRef={suppressReturnFocusRef} />
    </BlockMenuOverlay>
  );
}
