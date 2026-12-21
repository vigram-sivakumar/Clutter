// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { useRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EmojiTray } from '@components/emoji-tray/EmojiTray';
import { IconPicker } from './IconPicker';

const openDialog = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: openDialog }));

const handlers = {
  onClose: vi.fn(),
  onSelect: vi.fn(),
  onUploadImage: vi.fn(),
  onRemove: vi.fn(),
};

function Harness({ hasAvatar = false }: { hasAvatar?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref}>anchor</button>
      <IconPicker anchorRef={ref} open hasIcon={hasAvatar} removeLabel="Remove avatar" {...handlers} />
    </>
  );
}

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(cleanup);

describe('IconPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  it('shows the emoji picker on the Emoji tab and the upload step on the Image tab', () => {
    render(<Harness />);
    expect(screen.getByPlaceholderText('Search emoji')).toBeVisible();
    expect(screen.getByText('Upload')).not.toBeVisible();

    fireEvent.click(screen.getByText('Image'));
    expect(screen.getByText('Upload')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Upload' })).toHaveClass('button--filled');
    expect(screen.getByRole('button', { name: 'Upload' })).not.toHaveClass('button--primary');
    expect(screen.getByRole('button', { name: 'Upload' })).toHaveClass('button--large');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveClass('button--ghost', 'button--small');
    expect(screen.getByRole('button', { name: 'Cancel' })).not.toHaveClass('button--outline', 'button--large');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('button--primary', 'button--small');
    expect(screen.getByRole('button', { name: 'Save' })).not.toHaveClass('button--large');
    expect(screen.getByRole('button', { name: 'Save' }).closest('.icon-picker')).toHaveAttribute('data-tab', 'image');
    expect(screen.getByPlaceholderText('Search emoji')).not.toBeVisible();

    fireEvent.click(screen.getByText('Emoji'));
    expect(screen.getByPlaceholderText('Search emoji')).toBeVisible();
    expect(screen.getByPlaceholderText('Search emoji').closest('.icon-picker')).toHaveAttribute('data-tab', 'emoji');
  });

  it('moves focus between tabs without replacing the selected panel until activation', () => {
    render(<Harness />);
    const emoji = screen.getByRole('tab', { name: 'Emoji' });
    const image = screen.getByRole('tab', { name: 'Image' });
    const search = screen.getByPlaceholderText('Search emoji');
    const emojiPanel = screen.getByRole('tabpanel', { name: 'Emoji' });
    expect([emoji.tabIndex, image.tabIndex]).toEqual([0, 0]);
    expect(emoji.getAttribute('aria-controls')).toBe(emojiPanel.id);
    emoji.focus();
    fireEvent.keyDown(emoji, { key: 'ArrowRight' });
    expect(image).toHaveFocus();
    expect([emoji.tabIndex, image.tabIndex]).toEqual([0, 0]);
    expect(emoji).toHaveAttribute('aria-selected', 'true');
    expect(search).toBeVisible();
    fireEvent.click(image);
    const imagePanel = screen.getByRole('tabpanel', { name: 'Image' });
    expect(image.getAttribute('aria-controls')).toBe(imagePanel.id);
    expect(image).toHaveAttribute('aria-selected', 'true');
    expect(emojiPanel).not.toBeVisible();
    expect(handlers.onUploadImage).not.toHaveBeenCalled();
    fireEvent.keyDown(image, { key: 'ArrowLeft' });
    expect(emoji).toHaveFocus();
    expect(imagePanel).toBeVisible();
    fireEvent.click(emoji);
    expect(search).toBeVisible();
    expect(screen.getByPlaceholderText('Search emoji')).toBe(search);
  });

  describe('Image URL draft', () => {
    const source = 'https://example.com/logo.png';
    const created: HTMLImageElement[] = [];
    const OriginalImage = window.Image;

    beforeEach(() => {
      created.length = 0;
      vi.stubGlobal('Image', function(this: unknown) {
        const image = new OriginalImage();
        created.push(image);
        return image;
      });
    });
    afterEach(() => vi.stubGlobal('Image', OriginalImage));

    function showImage() {
      render(<Harness />);
      fireEvent.click(screen.getByText('Image'));
      return screen.getByPlaceholderText('Paste image URL');
    }

    it('keeps URL editing local and validates only on the primary Save action', () => {
      const field = showImage();
      const save = screen.getByRole('button', { name: 'Save' });
      expect(save).toHaveClass('button--primary');
      expect(save).toBeDisabled();
      expect(screen.getByText('or')).toBeVisible();
      fireEvent.change(field, { target: { value: source } });
      expect(created).toHaveLength(0);
      expect(handlers.onUploadImage).not.toHaveBeenCalled();
      fireEvent.click(save);
      expect(created).toHaveLength(1);
      expect(handlers.onUploadImage).not.toHaveBeenCalled();
      fireEvent.load(created[0]!);
      expect(handlers.onUploadImage).toHaveBeenCalledExactlyOnceWith(source);
      expect(openDialog).not.toHaveBeenCalled();
    });

    it('Cancel discards an entered URL and any pending probe', () => {
      const field = showImage();
      fireEvent.change(field, { target: { value: source } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(handlers.onClose).toHaveBeenCalledOnce();
      expect(field).toHaveValue('');
      fireEvent.load(created[0]!);
      expect(handlers.onUploadImage).not.toHaveBeenCalled();
      expect(handlers.onRemove).not.toHaveBeenCalled();
    });

    it('an invalid or unloadable address leaves the existing selection alone', () => {
      const field = showImage();
      fireEvent.change(field, { target: { value: 'file:///tmp/logo.png' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid web address');
      expect(created).toHaveLength(0);
      fireEvent.change(field, { target: { value: source } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      fireEvent.error(created[0]!);
      expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load this image');
      expect(handlers.onUploadImage).not.toHaveBeenCalled();
    });

    it('a native upload wins over a pending URL check and needs no Save', async () => {
      openDialog.mockResolvedValue('/outside/logo.png');
      const field = showImage();
      fireEvent.change(field, { target: { value: source } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await act(async () => screen.getByRole('button', { name: 'Upload' }).click());
      fireEvent.load(created[0]!);
      expect(handlers.onUploadImage).toHaveBeenCalledExactlyOnceWith('/outside/logo.png');
    });
  });

  it('reports a selected emoji', () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByRole('button', { name: /grinning face/i })[0]!);
    expect(handlers.onSelect).toHaveBeenCalledWith('😀');
  });

  it('reports an uploaded image path, and offers no vault assets', async () => {
    openDialog.mockResolvedValue('/Users/me/Pictures/logo.png');
    render(<Harness />);
    fireEvent.click(screen.getByText('Image'));
    await act(async () => screen.getByText('Upload').click());

    expect(handlers.onUploadImage).toHaveBeenCalledWith('/Users/me/Pictures/logo.png');
    expect(screen.queryByText(/vault|assets/i)).toBeNull();
    expect(screen.queryByText('Link')).toBeNull();
    expect(screen.queryByText('Unsplash')).toBeNull();
  });

  it('removes through the one top-level trash action, enabled only with an avatar', () => {
    const { unmount } = render(<Harness />);
    expect(screen.getAllByRole('button', { name: /remove/i })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Remove avatar' })).toBeDisabled();
    unmount();

    render(<Harness hasAvatar />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove avatar' }));
    expect(handlers.onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Remove icon' })).toBeNull();
  });
});

describe('EmojiTray remove button', () => {
  it('stays by default for every other caller', () => {
    render(<EmojiTray onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: 'Remove icon' })).toBeInTheDocument();
  });
});

describe('IconPicker without image capability', () => {
  it('retains the emoji-only picker without offering an upload action', () => {
    function EmojiOnly() {
      const ref = useRef<HTMLButtonElement>(null);
      return <><button ref={ref}>anchor</button><IconPicker anchorRef={ref} open hasIcon={false} onClose={() => {}} onSelect={handlers.onSelect} /></>;
    }
    render(<EmojiOnly />);
    expect(screen.getByPlaceholderText('Search emoji')).toBeVisible();
    expect(screen.queryByText('Image')).toBeNull();
    expect(screen.queryByText('Upload')).toBeNull();
  });
  it('is a modal named Choose icon that keeps Tab and Shift+Tab inside the picker', () => {
    render(<Harness />);
    const dialog = screen.getByRole('dialog', { name: 'Choose icon' });
    // Narrow the grid first: every emoji is a tab stop, and the full grid makes each Tab slow under load.
    fireEvent.change(screen.getByPlaceholderText('Search emoji'), { target: { value: 'mango' } });
    for (const shiftKey of [true, true, false, false, false]) {
      fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });
});
