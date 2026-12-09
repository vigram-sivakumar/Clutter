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
      { initialProps: { folderId: 'folder-a' as string | undefined } },
    );
    return { ...hook, setCount: (next: number) => { count = next; } };
  }

  it('shows immediately, updates the count, and stays persistent', () => {
    const hook = setup();
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({
      title: '2 notes found in this folder',
      position: 'bottom-right',
      isDismissable: false,
    }));
    hook.setCount(3);
    hook.rerender({ folderId: 'folder-a' });
    expect(toast.show).toHaveBeenCalledTimes(2);
    expect(toast.show).toHaveBeenLastCalledWith(expect.objectContaining({
      title: '3 notes found in this folder',
    }));
    hook.setCount(0);
    hook.rerender({ folderId: 'folder-a' });
    expect(toast.dismiss).toHaveBeenCalledWith(1);
    expect(toast.show).toHaveBeenCalledTimes(2);
    act(() => { vi.advanceTimersByTime(1200); });
    expect(toast.show).toHaveBeenCalledTimes(2);
  });

  it('dismisses on navigation and shows immediately on return', () => {
    const hook = setup();
    expect(toast.show).toHaveBeenCalledTimes(1);
    hook.rerender({ folderId: undefined });
    expect(toast.dismiss).toHaveBeenCalledWith(1);
    hook.rerender({ folderId: 'folder-b' });
    expect(toast.show).toHaveBeenCalledTimes(2);
  });
});
