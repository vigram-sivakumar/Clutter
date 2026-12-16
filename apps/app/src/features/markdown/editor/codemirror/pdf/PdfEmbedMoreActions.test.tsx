// @vitest-environment jsdom

import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { InlineMediaActionsMenu } from '../media-presentation/InlineMediaActionsMenu';
import { useBlockResourceMove } from '../media-presentation/useBlockResourceMove';
import type { BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import type { PickerListItem } from '@components/picker-list/PickerList.types';

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => { vi.stubGlobal('ResizeObserver', ResizeObserverMock); });
afterAll(() => { vi.unstubAllGlobals(); });
afterEach(cleanup);

const destinations: PickerListItem[] = [{ id: 'target', title: 'Target', level: 0, parentId: null }];

function Harness({ onMoveResource, onCreateFolder }: {
  onMoveResource?: (id: string, destination: string | null) => void;
  onCreateFolder?: (name: string) => Promise<string>;
}) {
  const [request, setRequest] = useState<{ resourceId: string; anchor: BlockMenuAnchor } | null>(null);
  const move = useBlockResourceMove({ anchor: request?.anchor ?? null, resourceId: request?.resourceId ?? null,
    destinations, onMoveResource, onCreateFolder });
  return (
    <>
      {['first', 'second'].map(resourceId => (
        <div key={resourceId} className={resourceId === 'first' ? 'cm-pdf-embed-container' : 'cm-image-container'}>
          <button onClick={event => setRequest({ resourceId, anchor: { current: event.currentTarget } })}>
            {resourceId}
          </button>
        </div>
      ))}
      <InlineMediaActionsMenu kind="pdf" currentAlignment="left" isRemoteReference={false} anchor={request?.resourceId === 'first' ? request.anchor : null}
        onClose={() => setRequest(null)} onMove={move.onMove} moveSuppressReturnFocusRef={move.suppressReturnFocusRef} />
      <InlineMediaActionsMenu kind="image" anchor={request?.resourceId === 'second' ? request.anchor : null}
        currentMode="fit" currentAlignment="left" isRemoteReference={false}
        onClose={() => setRequest(null)} onSelectMode={() => {}} onSelectAlignment={() => {}}
        onCopyLink={() => {}} onDownload={() => {}} onRemove={() => {}}
        onMove={move.onMove} moveSuppressReturnFocusRef={move.suppressReturnFocusRef} />
      {move.picker}
    </>
  );
}

function openMove(resourceId: string) {
  fireEvent.click(screen.getByRole('button', { name: resourceId }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move to…' }));
  return screen.getByPlaceholderText('Search folders');
}

describe('Shared PDF and image Move continuation', () => {
  it('ignores delayed Create completion after cancellation without closing or retargeting a newer picker', async () => {
    let complete!: (id: string) => void;
    const creation = new Promise<string>(resolve => { complete = resolve; });
    const onCreateFolder = vi.fn(() => creation);
    const onMoveResource = vi.fn();
    render(<Harness onCreateFolder={onCreateFolder} onMoveResource={onMoveResource} />);
    const search = openMove('first');
    expect(document.querySelector('.cm-pdf-embed-container')?.getAttribute('data-move-picker-open')).toBe('true');
    fireEvent.change(search, { target: { value: 'New destination' } });
    fireEvent.click(document.getElementById('picker-list-create')!);
    expect(onCreateFolder).toHaveBeenCalledWith('New destination');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByPlaceholderText('Search folders')).toBeNull();
    expect(document.querySelector('.cm-pdf-embed-container')?.hasAttribute('data-move-picker-open')).toBe(false);

    openMove('second');
    expect(document.querySelector('.cm-image-container')?.getAttribute('data-move-picker-open')).toBe('true');
    await act(async () => { complete('created'); await creation; });
    expect(onMoveResource).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Search folders')).toBeDefined();
    fireEvent.click(screen.getByText('Target'));
    expect(onMoveResource).toHaveBeenCalledTimes(1);
    expect(onMoveResource).toHaveBeenCalledWith('second', 'target');
    expect(document.querySelector('.cm-image-container')?.hasAttribute('data-move-picker-open')).toBe(false);
  });

  it('closes a pending picker when Move capability disappears and does not offer an unusable Move action', () => {
    const onMoveResource = vi.fn();
    const { rerender } = render(<Harness onMoveResource={onMoveResource} />);
    openMove('first');
    rerender(<Harness />);
    expect(screen.queryByPlaceholderText('Search folders')).toBeNull();
    expect(document.querySelector('.cm-pdf-embed-container')?.hasAttribute('data-move-picker-open')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'second' }));
    expect(screen.queryByRole('menuitem', { name: 'Move to…' })).toBeNull();
    expect(onMoveResource).not.toHaveBeenCalled();
  });
});
