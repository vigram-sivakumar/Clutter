// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Application } from '@core/application/Application';
import { useMisplacedContentToast } from './useMisplacedContentToast';

const toast = vi.hoisted(() => ({ show: vi.fn(() => 1), dismiss: vi.fn(), fail: vi.fn() }));
vi.mock('@components/toast/ToastProvider', () => ({ useToast: () => toast }));

describe('misplaced content Toast appearance', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function setup() {
    let count = 2;
    const application = {
      membershipSelector: {
        countMisplacedAssetNotes: () => count,
        countMisplacedWorkspaceAssets: () => count,
      },
    } as unknown as Application;
    const hook = renderHook(({ folderId }: { folderId: string | undefined }) =>
      useMisplacedContentToast(application, folderId, 'note', false),
      { initialProps: { folderId: 'folder-a' } },
    );
    return { ...hook, setCount: (next: number) => { count = next; } };
  }

  it('waits 1200ms, uses the latest count, and stays persistent', () => {
    const hook = setup();
    act(() => { vi.advanceTimersByTime(600); });
    hook.setCount(3);
    hook.rerender({ folderId: 'folder-a' });
    act(() => { vi.advanceTimersByTime(599); });
    expect(toast.show).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({
      title: '3 notes found in this folder',
      position: 'bottom-right',
      isDismissable: false,
    }));
    hook.setCount(1);
    hook.rerender({ folderId: 'folder-a' });
    expect(toast.show).toHaveBeenCalledTimes(2);
  });

  it('cancels on navigation and starts a fresh delay for the new folder', () => {
    const hook = setup();
    act(() => { vi.advanceTimersByTime(1000); });
    hook.rerender({ folderId: 'folder-b' });
    act(() => { vi.advanceTimersByTime(1199); });
    expect(toast.show).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(toast.show).toHaveBeenCalledTimes(1);
    hook.rerender({ folderId: undefined });
    expect(toast.dismiss).toHaveBeenCalledWith(1);
  });
});
