// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SpaceAvatar, type SpaceAvatarProps } from './SpaceAvatar';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderAvatar(props: Partial<SpaceAvatarProps> & Pick<SpaceAvatarProps, 'avatar'>) {
  return render(<SpaceAvatar folderName="vault" {...props} />);
}

describe('SpaceAvatar: initial', () => {
  it('shows the uppercased first letter of the folder name', () => {
    const { container } = renderAvatar({ avatar: { type: 'initial' }, folderName: 'notes' });
    expect(container.querySelector('.space__initial')).toHaveTextContent('N');
  });

  it('renders an empty initial for an empty or blank folder name', () => {
    for (const folderName of ['', '   ']) {
      const { container, unmount } = renderAvatar({ avatar: { type: 'initial' }, folderName });
      expect(container.querySelector('.space__initial')).toBeEmptyDOMElement();
      expect(container).not.toHaveTextContent('undefined');
      unmount();
    }
  });

  it('keeps a leading surrogate pair whole', () => {
    const { container } = renderAvatar({ avatar: { type: 'initial' }, folderName: '𝒜bc' });
    expect(container.querySelector('.space__initial')?.textContent).toBe('𝒜');
  });
});

describe('SpaceAvatar: emoji', () => {
  it('renders the chosen emoji, not an image or the initial', () => {
    const { container } = renderAvatar({ avatar: { type: 'emoji', emoji: '🚀' } });
    expect(container.querySelector('.emoji-icon')).toHaveTextContent('🚀');
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toBeNull();
  });

  it('falls back to the initial for an empty emoji', () => {
    const { container } = renderAvatar({ avatar: { type: 'emoji', emoji: '' } });
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
  });
});

describe('SpaceAvatar: image', () => {
  it('shows the initial until the image loads successfully', () => {
    const { container } = renderAvatar({ avatar: { type: 'image', src: 'Assets/avatar.png' } });
    const image = container.querySelector('img')!;
    expect(image).not.toBeVisible();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
    fireEvent.load(image);
    expect(image).toBeVisible();
    expect(container.querySelector('.space__initial')).toBeNull();
  });

  it.each(['', '   '])('does not resolve or load an empty image reference (%j)', (src) => {
    const resolveImageUrl = vi.fn(() => 'asset://localhost/');
    const { container } = renderAvatar({ avatar: { type: 'image', src }, resolveImageUrl });
    expect(resolveImageUrl).not.toHaveBeenCalled();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
  });

  it('removes a previous image immediately when the next Space has only an initial', () => {
    const resolveImageUrl = vi.fn((src: string) => src);
    const { container, rerender } = renderAvatar({
      avatar: { type: 'image', src: 'Assets/avatar.png' }, resolveImageUrl,
    });
    fireEvent.load(container.querySelector('img')!);
    resolveImageUrl.mockClear();
    rerender(<SpaceAvatar folderName="coconut" avatar={{ type: 'initial' }} resolveImageUrl={resolveImageUrl} />);
    expect(resolveImageUrl).not.toHaveBeenCalled();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('C');
  });

  it('does not reuse a loaded image’s visibility for a different image', () => {
    const { container, rerender } = renderAvatar({ avatar: { type: 'image', src: 'Assets/old.png' } });
    fireEvent.load(container.querySelector('img')!);
    rerender(<SpaceAvatar folderName="next" avatar={{ type: 'image', src: 'Assets/new.png' }} />);
    expect(container.querySelector('img')).not.toBeVisible();
    expect(container.querySelector('.space__initial')).toHaveTextContent('N');
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('N');
  });

  it('retains the actual old image while replacing the same registered Space, then promotes the loaded node', () => {
    vi.useFakeTimers();
    const ui = (src: string, spaceKey = '/spaces/vault') => (
      <SpaceAvatar avatar={{ type: 'image', src }} folderName="vault" spaceKey={spaceKey} showReplacementSpinner />
    );
    const { container, rerender } = render(ui('old.png'));
    const old = container.querySelector('img')!;
    const frame = container.querySelector('.space__avatar');
    fireEvent.load(old);
    rerender(ui('new.png'));
    const pending = container.querySelector<HTMLImageElement>('img[data-thumbnail-pending]')!;
    expect(container.querySelector('.space__avatar')).toBe(frame);
    expect(container.querySelector('img[data-thumbnail-retained]')).toBe(old);
    expect(old).toBeVisible();
    expect(pending).not.toBeVisible();
    expect(container.querySelector('.space__initial')).toBeNull();
    act(() => vi.advanceTimersByTime(299));
    expect(screen.queryByRole('progressbar')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    fireEvent.load(pending);
    expect(container.querySelector('img')).toBe(pending);
    expect(screen.queryByRole('progressbar')).toBeNull();
    rerender(ui('other.png', '/different/vault'));
    expect(container.querySelector('img[data-thumbnail-retained]')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
  });

  it('retains the same Space’s emoji during image loading, then uses the initial if the replacement fails', () => {
    const ui = (avatar: SpaceAvatarProps['avatar']) => (
      <SpaceAvatar avatar={avatar} folderName="vault" spaceKey="/spaces/vault" />
    );
    const { container, rerender } = render(ui({ type: 'emoji', emoji: '🚀' }));
    rerender(ui({ type: 'image', src: 'new.png' }));
    expect(container.querySelector('.emoji-icon')).toHaveTextContent('🚀');
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('.emoji-icon')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
    rerender(ui({ type: 'image', src: 'next.png' }));
    expect(container.querySelector('.emoji-icon')).toBeNull();
    fireEvent.load(container.querySelector('img')!);
    rerender(ui({ type: 'initial' }));
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
  });

  it('does not retain the retired private file after a failed replacement or reuse it for the next request', () => {
    const ui = (src: string) => <SpaceAvatar folderName="vault" spaceKey="/vault" avatar={{ type: 'image', src }} />;
    const { container, rerender } = render(ui('old.png'));
    fireEvent.load(container.querySelector('img')!);
    rerender(ui('broken.png'));
    fireEvent.error(container.querySelector('img[data-thumbnail-pending]')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
    rerender(ui('next.png'));
    expect(container.querySelector('img[data-thumbnail-retained]')).toBeNull();
  });

  it('discards a retired avatar immediately when a replacement cannot resolve', () => {
    const ui = (src: string) => <SpaceAvatar folderName="vault" spaceKey="/vault"
      avatar={{ type: 'image', src }} resolveImageUrl={value => value === 'missing.png' ? null : value} />;
    const { container, rerender } = render(ui('old.png'));
    fireEvent.load(container.querySelector('img')!);
    rerender(ui('missing.png'));
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
    rerender(ui('next.png'));
    expect(container.querySelector('img[data-thumbnail-retained]')).toBeNull();
  });

  it('loads a local asset path through the injected resolver', () => {
    const resolveImageUrl = vi.fn((src: string) => `asset://localhost/${src}`);
    const { container } = renderAvatar({
      avatar: { type: 'image', src: 'Assets/Avatar.jpg' },
      resolveImageUrl,
    });
    expect(resolveImageUrl).toHaveBeenCalledWith('Assets/Avatar.jpg');
    expect(container.querySelector('.space__avatar img.app-thumbnail__image')).toHaveAttribute(
      'src',
      'asset://localhost/Assets/Avatar.jpg'
    );
  });

  it.each([
    'Assets/Avatar.png',
    'Assets/Avatar.PNG',
    'https://example.com/a.png?size=2',
    'Assets/Avatar.jpg',
    'Assets/png',
  ])('%s: uses the same thumbnail presentation regardless of format', (src) => {
    const { container } = renderAvatar({ avatar: { type: 'image', src } });
    const frame = container.querySelector('.space__avatar') as HTMLElement;
    expect(frame.className).toBe('app-thumbnail space__avatar');
    expect(frame.querySelector('img')).toHaveAttribute('src', src);
  });

  it('uses a remote URL as-is when no resolver is given', () => {
    const { container } = renderAvatar({
      avatar: { type: 'image', src: 'https://example.com/a.png' },
    });
    expect(container.querySelector('.space__avatar img.app-thumbnail__image')).toHaveAttribute(
      'src',
      'https://example.com/a.png'
    );
  });

  it('shows the initial when the resolver yields nothing to load', () => {
    const { container } = renderAvatar({
      avatar: { type: 'image', src: 'Assets/gone.jpg' },
      resolveImageUrl: () => null,
    });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
  });

  it('falls back to the initial when the image fails to load', () => {
    const { container } = renderAvatar({
      avatar: { type: 'image', src: 'https://example.com/broken.png' },
    });
    fireEvent.error(container.querySelector('.space__avatar img.app-thumbnail__image') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.space__initial')).toHaveTextContent('V');
  });

  it('retries with a new image after an earlier one failed', () => {
    const { container, rerender } = renderAvatar({
      avatar: { type: 'image', src: 'https://example.com/broken.png' },
    });
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(
      <SpaceAvatar
        folderName="vault"
        avatar={{ type: 'image', src: 'https://example.com/ok.png' }}
      />
    );
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.com/ok.png');
  });
});

describe('SpaceAvatar: badge', () => {
  it('draws no wrapper and no badge by default', () => {
    const { container } = renderAvatar({ avatar: { type: 'initial' } });
    expect(container.querySelector('.space__badged')).toBeNull();
    expect(container.querySelector('.space__badge')).toBeNull();
  });

  it('puts an error badge with an exclamation mark over any kind of avatar, keeping the avatar itself', () => {
    const avatars = [
      { type: 'initial' },
      { type: 'emoji', emoji: '🌿' },
      { type: 'image', src: 'https://example.com/a.png' },
    ] as const;
    for (const avatar of avatars) {
      const { container, unmount } = renderAvatar({ avatar, badge: 'error', badgeLabel: 'Folder not found' });
      const badge = container.querySelector('.space__badged > .space__badge--error');
      expect(badge).not.toBeNull();
      expect(badge).toHaveClass('space__badge');
      expect(badge).toHaveAttribute('role', 'img');
      expect(badge).toHaveAttribute('aria-label', 'Folder not found');
      expect(badge!.querySelector('svg')).not.toBeNull();
      if (avatar.type === 'image') {
        const thumbnail = container.querySelector('.space__badged > .app-thumbnail.space__avatar');
        expect(thumbnail).not.toBeNull();
        const image = thumbnail!.querySelector('img')!;
        expect(image).toHaveAttribute('src', avatar.src);
        expect(thumbnail!.querySelector('.space__initial')).toHaveTextContent('V');
        fireEvent.load(image);
        expect(image).toBeVisible();
        expect(thumbnail!.querySelector('.space__initial')).toBeNull();
        expect(badge).toBeVisible();
      } else {
        const kind = avatar.type === 'initial' ? '.space__initial' : '.emoji-icon';
        expect(container.querySelector(`.space__badged > ${kind}, .space__badged > .app-icon ${kind}`)).not.toBeNull();
      }
      unmount();
    }
  });

  it('keeps the initial fallback of a failed image under the badge', () => {
    const { container } = renderAvatar({
      avatar: { type: 'image', src: 'x.png' },
      folderName: 'coconut',
      badge: 'error',
    });
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('.space__badged .space__initial')).toHaveTextContent('C');
    expect(container.querySelector('.space__badge--error')).not.toBeNull();
  });
});

