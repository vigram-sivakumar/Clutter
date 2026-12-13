// @vitest-environment jsdom

import { imageQualityRegistry } from '@shared/image/imageQualityRegistry';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ImageOverlay } from './ImageOverlay';
import type { ImageOverlayImage } from './ImageOverlay';

// Overlay's positioning logic observes anchor/surface size via
// ResizeObserver, which jsdom doesn't implement — stubbed the same way
// OverflowMenu.test.tsx/Overlay.test.tsx already do.
class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const localImage: ImageOverlayImage = {
  url: 'file:///vault/Assets/hero.png',
  alt: 'Hero image',
  resourceId: 'resource-1',
};

const externalImage: ImageOverlayImage = {
  url: 'https://example.com/image.png',
  alt: 'External image',
  // No resourceId — nothing in the vault backs this URL.
};

const localFileActions = () => ({
  onRevealResourceInFinder: vi.fn(),
  onCopyResourcePath: vi.fn(),
  onDownloadResource: vi.fn(),
  onMoveResource: vi.fn(),
  resourceMoveDestinations: [{ id: 'folder-1', title: 'Projects', level: 0, parentId: null }],
});

describe('ImageOverlay', () => {
  it('suspends background editor input while an image without actions is open and releases it on close', () => {
    const handler = vi.fn();
    const view = render(<div contentEditable suppressContentEditableWarning tabIndex={0} onKeyDown={handler}>Editor</div>);
    const editor = screen.getByText('Editor');
    editor.focus();
    view.rerender(<><div contentEditable suppressContentEditableWarning tabIndex={0} onKeyDown={handler}>Editor</div><ImageOverlay image={externalImage} onClose={vi.fn()} /></>);
    const surface = screen.getByRole('dialog', { name: 'External image' });
    expect(surface).toHaveFocus();
    const background = screen.getByText('Editor');
    expect(background.closest('[inert]')).not.toBeNull();
    for (const key of ['Enter', 'Backspace', 'Delete', 'a']) {
      expect(fireEvent.keyDown(background, { key })).toBe(false);
    }
    expect(handler).not.toHaveBeenCalled();
    expect(background.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true, cancelable: true, inputType: 'insertText', data: 'x',
    }))).toBe(false);
    view.rerender(<><div contentEditable suppressContentEditableWarning tabIndex={0} onKeyDown={handler}>Editor</div><ImageOverlay image={null} onClose={vi.fn()} /></>);
    expect(screen.getByText('Editor').closest('[inert]')).toBeNull();
    fireEvent.keyDown(screen.getByText('Editor'), { key: 'a' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('renders the image', () => {
    render(<ImageOverlay image={localImage} onClose={vi.fn()} />);

    expect(screen.getByAltText('Hero image')).toBeInTheDocument();
  });

  it('closing still works exactly as before — Escape closes the overlay', async () => {
    const onClose = vi.fn();
    render(<ImageOverlay image={localImage} onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });

  it('closing still works exactly as before — an outside (backdrop) click closes the overlay', () => {
    const onClose = vi.fn();
    render(<ImageOverlay image={localImage} onClose={onClose} />);

    const backdrop = document.querySelector('.overlay__backdrop');
    if (!backdrop) {
      throw new Error('expected a backdrop element');
    }
    fireEvent.click(backdrop);

    expect(onClose).toHaveBeenCalled();
  });

  describe('More Actions control', () => {
    it('is present for a local VaultResource with a granted operation', () => {
      render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

      expect(
        screen.getByRole('button', { name: 'More actions' })
      ).toBeInTheDocument();
    });

    it('omits an empty local menu and does not offer ungranted actions', () => {
      const onDownloadResource = vi.fn();
      const view = render(<ImageOverlay image={localImage} onClose={vi.fn()} />);
      expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
      view.rerender(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={onDownloadResource} />);
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Download']);
      fireEvent.click(screen.getByText('Download'));
      expect(onDownloadResource).toHaveBeenCalledExactlyOnceWith('resource-1');
    });

    it('retires the Move picker when capability is revoked, without reopening it on regrant', async () => {
      let finish!: (id: string) => void;
      const onCreateFolder = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
      const actions = localFileActions();
      const props = { image: localImage, onClose: vi.fn() };
      const view = render(<ImageOverlay {...props} {...actions} onCreateFolder={onCreateFolder} />);
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByText('Move to…'));
      fireEvent.change(screen.getByPlaceholderText('Search folders'), { target: { value: 'Marketing' } });
      fireEvent.click(document.getElementById('picker-list-create')!);
      expect(onCreateFolder).toHaveBeenCalledExactlyOnceWith('Marketing');
      view.rerender(<ImageOverlay {...props} {...actions} safeOnly onCreateFolder={onCreateFolder} />);
      view.rerender(<ImageOverlay {...props} {...actions} onCreateFolder={onCreateFolder} />);
      await act(async () => { finish('folder-new'); });
      expect(actions.onMoveResource).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog', { name: 'Move to' })).toBeNull();
    });

    it('is absent for an external URL with no matching VaultResource — never an empty/disabled menu instead', () => {
      render(<ImageOverlay image={externalImage} onClose={vi.fn()} />);

      expect(
        screen.queryByRole('button', { name: 'More actions' })
      ).not.toBeInTheDocument();
    });

    it('is visible immediately, with no hover needed', () => {
      render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

      const button = screen.getByRole('button', { name: 'More actions' });
      // No opacity/visibility gating class the way the inline widget's own
      // hover-reveal control has (`.cm-image-container:hover .cm-media-controls`)
      // — this control's container never needs that rule at all.
      expect(button).toBeVisible();
    });

    it('has no Edit Source button — only More Actions', () => {
      render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

      expect(
        screen.queryByRole('button', { name: /edit source/i })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /hide source/i })
      ).not.toBeInTheDocument();
    });

    it('exposes file actions directly, with Move and Archive separated', () => {
      render(<ImageOverlay image={localImage} onClose={vi.fn()} {...localFileActions()} onArchiveResource={vi.fn()} />);

      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

      expect(Array.from(screen.getByRole('menu').children).map(item => item.getAttribute('role') === 'separator' ? '---' : item.textContent)).toEqual([
        'Move to…', '---', 'Reveal in Finder', 'Copy path', 'Download', '---', 'Move to archive',
      ]);
      expect(screen.getByText('Move to…')).toBeInTheDocument();
      expect(screen.getByText('Reveal in Finder')).toBeInTheDocument();
      expect(screen.getByText('Copy path')).toBeInTheDocument();
      expect(screen.getByText('Download')).toBeInTheDocument();
      expect(screen.getByText('Move to archive')).toBeInTheDocument();
      expect(screen.queryByText('Rename')).not.toBeInTheDocument();
    });

    it('the control remains visible once the menu is open', () => {
      render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

      const button = screen.getByRole('button', { name: 'More actions' });
      fireEvent.click(button);

      expect(button).toBeVisible();
    });

    it('Reveal in Finder dispatches with the resolved resource id', () => {
      const onRevealResourceInFinder = vi.fn();
      render(
        <ImageOverlay
          image={localImage}
          onClose={vi.fn()}
          onRevealResourceInFinder={onRevealResourceInFinder}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByText('Reveal in Finder'));

      expect(onRevealResourceInFinder).toHaveBeenCalledWith('resource-1');
    });

    it('Download dispatches with the resolved resource id', () => {
      const onDownloadResource = vi.fn();
      render(
        <ImageOverlay
          image={localImage}
          onClose={vi.fn()}
          onDownloadResource={onDownloadResource}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByText('Download'));

      expect(onDownloadResource).toHaveBeenCalledWith('resource-1');
    });

    it('omits archive when no archive capability is supplied (including embed viewers)', () => {
      render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      expect(screen.queryByText('Move to archive')).not.toBeInTheDocument();
      expect(screen.getByText('Download')).toBeInTheDocument();
    });

    it('Archive dispatches with the resolved resource id', () => {
      const onArchiveResource = vi.fn();
      render(
        <ImageOverlay
          image={localImage}
          onClose={vi.fn()}
          onArchiveResource={onArchiveResource}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByText('Move to archive'));

      expect(onArchiveResource).toHaveBeenCalledWith('resource-1');
    });

    it('Copy path opens a working submenu (hover) with the correct resource id + format on selection', () => {
      const onCopyResourcePath = vi.fn();
      render(
        <ImageOverlay
          image={localImage}
          onClose={vi.fn()}
          onCopyResourcePath={onCopyResourcePath}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      fireEvent.mouseEnter(screen.getByText('Copy path'));

      expect(screen.getByText('From vault')).toBeInTheDocument();
      expect(screen.getByText('Full path')).toBeInTheDocument();
      expect(screen.getByText('As Markdown')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Full path'));

      expect(onCopyResourcePath).toHaveBeenCalledWith('resource-1', 'full-path');
    });

    it('Copy path submenu keyboard navigation works — ArrowRight opens it, ArrowDown/Enter selects, focus never leaks to the parent', () => {
      const onCopyResourcePath = vi.fn();
      render(
        <ImageOverlay
          image={localImage}
          onClose={vi.fn()}
          {...localFileActions()}
          onCopyResourcePath={onCopyResourcePath}
        />
      );

      const trigger = screen.getByRole('button', { name: 'More actions' });
      trigger.focus();
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(trigger);
      const parentMenu = screen.getByRole('menu');
      const owner = screen.getByRole('dialog', { name: 'Hero image' });
      expect(parentMenu.closest('.overlay')?.parentElement).toBe(owner);

      expect(parentMenu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'Move to…' }).id);
      fireEvent.keyDown(parentMenu, { key: 'ArrowDown' }); // Reveal in Finder
      fireEvent.keyDown(parentMenu, { key: 'ArrowDown' }); // Copy path
      fireEvent.keyDown(parentMenu, { key: 'ArrowRight' });

      const submenu = screen
        .getAllByRole('menu')
        .find((menu) => menu !== parentMenu)!;
      expect(document.activeElement).toBe(submenu);
      expect(submenu.closest('.overlay')?.parentElement).toBe(owner);
      expect(parentMenu.contains(submenu)).toBe(false);

      expect(submenu).toHaveAttribute('aria-activedescendant', screen.getByRole('menuitem', { name: 'From vault' }).id);
      fireEvent.keyDown(submenu, { key: 'Enter' });

      expect(onCopyResourcePath).toHaveBeenCalledWith('resource-1', 'at-vault');
    });

    it('selecting Move to… opens the destination picker, and choosing a destination dispatches with the resource id', async () => {
      const onMoveResource = vi.fn();
      render(
        <ImageOverlay
          image={localImage}
          onClose={vi.fn()}
          resourceMoveDestinations={[
            { id: 'folder-1', title: 'Projects', level: 0, parentId: null },
          ]}
          onMoveResource={onMoveResource}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      const oldPortal = screen.getByRole('menu').closest('.overlay')!;
      fireEvent.click(screen.getByText('Move to…'));

      await waitFor(() => {
        expect(screen.getByText('Projects')).toBeInTheDocument();
      });
      expect(oldPortal.isConnected).toBe(false);
      const owner = screen.getByRole('dialog', { name: 'Hero image', hidden: true });
      const picker = screen.getByRole('dialog', { name: 'Move to' });
      // A modal successor needs an independent body root; only nonmodal
      // transients belong inside the surviving image's scoped outlet.
      expect(picker.closest('.overlay')?.parentElement).toBe(document.body);
      expect(owner.closest('.overlay')).toHaveAttribute('inert');
      expect(picker.closest('.overlay')).not.toHaveAttribute('inert');
      fireEvent.click(screen.getByText('Projects'));

      expect(onMoveResource).toHaveBeenCalledWith('resource-1', 'folder-1');
      expect(screen.queryByRole('dialog', { name: 'Move to' })).toBeNull();
      expect(owner.closest('.overlay')).not.toHaveAttribute('inert');
    });

    it.each(['dismiss', 'replace-image'] as const)('does not move the original image after %s during folder creation', async retirement => {
      let finish!: (id: string) => void;
      const onCreateFolder = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
      const onMoveResource = vi.fn();
      const props = {
        onClose: vi.fn(), onMoveResource, onCreateFolder,
        resourceMoveDestinations: [{ id: 'folder-1', title: 'Projects', level: 0, parentId: null }],
      };
      const view = render(<ImageOverlay image={localImage} {...props} />);
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      fireEvent.click(screen.getByText('Move to…'));
      fireEvent.change(screen.getByPlaceholderText('Search folders'), { target: { value: 'Marketing' } });
      fireEvent.click(document.getElementById('picker-list-create')!);
      expect(onCreateFolder).toHaveBeenCalledExactlyOnceWith('Marketing');
      if (retirement === 'dismiss') fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      else view.rerender(<ImageOverlay image={{ ...localImage, resourceId: 'resource-2', url: 'file:///vault/Assets/other.png' }} {...props} />);
      await act(async () => { finish('folder-new'); });
      expect(onMoveResource).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog', { name: 'Move to' })).toBeNull();
    });

    describe('Set as cover image', () => {
      it('is omitted from the menu when onSetCoverImage is not supplied — capability-gated, same as the inline ImageOptionsMenu', () => {
        render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

        expect(screen.queryByText('Set as cover image')).not.toBeInTheDocument();
      });

      it('keeps cover and copy image direct and gives Move its own section', () => {
        render(
          <ImageOverlay
            image={localImage}
            onClose={vi.fn()}
            {...localFileActions()}
            onSetCoverImage={vi.fn()}
            onCopyImage={vi.fn()}
            onArchiveResource={vi.fn()}
          />
        );

        fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

        const menu = screen.getByRole('menu');
        const labels = Array.from(
          menu.querySelectorAll('[role="menuitem"]')
        ).map((el) => el.textContent);

        expect(labels).toEqual(['Set as cover image', 'Copy image', 'Move to…', 'Reveal in Finder', 'Copy path', 'Download', 'Move to archive']);
        expect(Array.from(menu.children).map(item => item.getAttribute('role') === 'separator' ? '---' : item.textContent)).toEqual([
          'Set as cover image', 'Copy image', '---', 'Move to…', '---', 'Reveal in Finder', 'Copy path', 'Download', '---', 'Move to archive',
        ]);
      });

      it('selecting it invokes onSetCoverImage and closes the menu', () => {
        const onSetCoverImage = vi.fn();
        render(
          <ImageOverlay
            image={localImage}
            onClose={vi.fn()}
            onSetCoverImage={onSetCoverImage}
          />
        );

        fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
        fireEvent.click(screen.getByText('Set as cover image'));

        expect(onSetCoverImage).toHaveBeenCalledTimes(1);
        expect(onSetCoverImage).toHaveBeenCalledWith();
        expect(screen.queryByText('Set as cover image')).not.toBeInTheDocument();
      });
    });

    describe('top-right-of-viewport positioning', () => {
      it('keeps viewport controls inside the modal surface but outside the animated image content', () => {
        render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);
        const dialog = screen.getByRole('dialog', { name: 'Hero image' });
        const button = screen.getByRole('button', { name: 'More actions' });
        const controls = button.closest('.image-overlay__controls-viewport');
        expect(dialog).toContainElement(button);
        expect(button.closest('.image-overlay__frame')).toBeNull();
        expect(button.closest('.overlay__content')).toBeNull();
        expect(controls?.parentElement).toBe(dialog);
        expect(dialog).toHaveAttribute('aria-modal', 'true');
      });

      it('keeps viewport positioning and local stacking without an independent global overlay z-index', () => {
        const css = readFileSync(join(__dirname, 'ImageOverlay.css'), 'utf8');
        const match = css.match(/\.image-overlay__controls-viewport\s*\{([^}]*)\}/);
        expect(match).not.toBeNull();
        const body = match![1]!;
        expect(body).toMatch(/position\s*:\s*fixed\s*;/);
        expect(body).toMatch(/inset\s*:\s*0\s*;/);
        expect(body).toMatch(/z-index\s*:\s*1\s*;/);
        expect(body).toMatch(/pointer-events\s*:\s*none\s*;/);
        expect(body).not.toContain('--z-overlay');
      });

      it('includes More actions in modal Tab navigation and prevents background focus', () => {
        render(<><button>Background</button><ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} /></>);
        const dialog = screen.getByRole('dialog', { name: 'Hero image' });
        const action = screen.getByRole('button', { name: 'More actions' });
        dialog.focus();
        fireEvent.keyDown(dialog, { key: 'Tab' });
        expect(action).toHaveFocus();
        fireEvent.keyDown(action, { key: 'Tab', shiftKey: true });
        expect(action).toHaveFocus();
        screen.getByText('Background').focus();
        expect(action).toHaveFocus();
        fireEvent.click(action);
        expect(screen.getByRole('menu')).toHaveFocus();
        fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
        expect(action).toHaveFocus();
      });
    });

    describe('own semantic class — independent from the inline Markdown-media control', () => {
      it('the trigger is a real Button (design-system chrome), not the inline widget\'s .cm-media-control', () => {
        render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

        const button = screen.getByRole('button', { name: 'More actions' });
        expect(button.classList.contains('button')).toBe(true);
        expect(button.classList.contains('button--ghost')).toBe(true);
        expect(button.classList.contains('button--small')).toBe(true);
        expect(button.classList.contains('cm-media-control')).toBe(false);
      });

      it('the button gets no persistent open-state class while the menu is open — no isActive, no .cm-media-control--active (2026-09-11 canonical-behavior pass: no More-actions trigger anywhere in the app keeps a background while open)', () => {
        render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

        const button = screen.getByRole('button', { name: 'More actions' });
        fireEvent.click(button);

        expect(button.classList.contains('button--active')).toBe(false);
        expect(button.classList.contains('cm-media-control--active')).toBe(false);
      });

      it('wrapped in its own .image-overlay__control positioning class, never .cm-media-controls', () => {
        render(<ImageOverlay image={localImage} onClose={vi.fn()} onDownloadResource={vi.fn()} />);

        const button = screen.getByRole('button', { name: 'More actions' });
        expect(button.closest('.image-overlay__control.button-group--raised')).not.toBeNull();
        expect(button.closest('.cm-media-controls')).toBeNull();
      });

      it('regression: ImageOverlay.css no longer styles .cm-media-controls/.cm-media-control at all — that CSS belongs exclusively to the inline widget now (MediaFloatingControls.css)', () => {
        const css = readFileSync(join(__dirname, 'ImageOverlay.css'), 'utf8');
        // Strip comments first — this file's own doc comments legitimately
        // mention `.cm-media-control` in prose (explaining what this
        // control deliberately does NOT reuse); only an actual selector
        // outside a comment would mean the CSS itself still styles it.
        const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

        expect(cssWithoutComments).not.toMatch(/\.cm-media-controls?\b/);
      });
    });
  });
});

describe('ImageOverlay — remote image actions', () => {
  const remoteActions = () => ({
    onSaveToVault: vi.fn(),
    onOpenInBrowser: vi.fn(),
    onCopyLink: vi.fn(),
    onDownload: vi.fn(),
  });
  const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
  const labels = () =>
    [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim());

  it('gives an image with no vault file the menu when remote actions are supplied', () => {
    render(<ImageOverlay image={externalImage} onClose={vi.fn()} remoteImageActions={remoteActions()} />);

    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument();
  });

  it('lists the asset menu with URL counterparts: Save to vault, Set as cover image (unavailable) | Open in browser, Copy URL, Download', () => {
    render(<ImageOverlay image={externalImage} onClose={vi.fn()} remoteImageActions={remoteActions()} />);

    openMenu();

    expect(labels()).toEqual(['Set as cover image', 'Save to vault', 'Open in browser', 'Copy URL', 'Download']);
    expect(screen.getByText('Set as cover image').closest('[role="menuitem"]')).toHaveAttribute('aria-disabled', 'true');
    for (const absent of ['Move to archive', 'Move to…', 'Reveal in Finder', 'Copy path', 'Rename']) {
      expect(screen.queryByText(absent)).not.toBeInTheDocument();
    }
  });

  it.each([
    ['Save to vault', 'onSaveToVault'],
    ['Open in browser', 'onOpenInBrowser'],
    ['Copy URL', 'onCopyLink'],
    ['Download', 'onDownload'],
  ] as const)('%s calls its action with the image\'s own URL', (label, action) => {
    const actions = remoteActions();
    render(<ImageOverlay image={externalImage} onClose={vi.fn()} remoteImageActions={actions} />);

    openMenu();
    fireEvent.click(screen.getByText(label));

    expect(actions[action]).toHaveBeenCalledWith('https://example.com/image.png');
    for (const other of Object.keys(actions) as (keyof typeof actions)[]) {
      if (other !== action) {
        expect(actions[other]).not.toHaveBeenCalled();
      }
    }
  });

  it('choosing the unavailable Set as cover image does nothing', () => {
    const actions = remoteActions();
    render(<ImageOverlay image={externalImage} onClose={vi.fn()} remoteImageActions={actions} />);

    openMenu();
    fireEvent.click(screen.getByText('Set as cover image'));

    for (const action of Object.values(actions)) {
      expect(action).not.toHaveBeenCalled();
    }
  });

  it('with a Set as cover image capability supplied, it is available for a remote image too', () => {
    const onSetCoverImage = vi.fn();
    render(
      <ImageOverlay
        image={externalImage}
        onClose={vi.fn()}
        remoteImageActions={remoteActions()}
        onSetCoverImage={onSetCoverImage}
      />
    );

    openMenu();
    fireEvent.click(screen.getByText('Set as cover image'));

    expect(onSetCoverImage).toHaveBeenCalledTimes(1);
  });

  it('a vault image keeps the resource menu — not the remote one — even with remote actions supplied', () => {
    render(<ImageOverlay image={localImage} onClose={vi.fn()} onRevealResourceInFinder={vi.fn()} remoteImageActions={remoteActions()} />);

    expect(screen.getAllByRole('button', { name: 'More actions' })).toHaveLength(1);
    openMenu();
    expect(screen.getByText('Reveal in Finder')).toBeInTheDocument();
    expect(screen.queryByText('Save to vault')).not.toBeInTheDocument();
  });
});

describe('ImageOverlay progressive display', () => {
  const remote = {
    url: 'https://images.unsplash.com/photo-a?ixid=1&w=4800',
    alt: 'Mountain',
  };

  afterEach(() => imageQualityRegistry.forget(remote.url, imageQualityRegistry.preferred(remote.url, '')));

  async function startUpgrade() {
    const regular = screen.getByAltText('Mountain') as HTMLImageElement;
    expect(regular).toHaveAttribute('src', remote.url.replace('4800', '1080'));
    Object.defineProperties(regular, {
      naturalWidth: { value: 1080 }, naturalHeight: { value: 720 },
      clientWidth: { value: 1500 }, clientHeight: { value: 1000 },
    });
    fireEvent.load(regular);
    await waitFor(() => expect(document.querySelector('img[data-quality-pending]')).not.toBeNull());
    const candidate = document.querySelector<HTMLImageElement>('img[data-quality-pending]')!;
    expect(candidate).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByAltText('Mountain')).toBe(regular);
    return { regular, candidate, frame: regular.parentElement! };
  }

  it.each([true, false])('keeps fitted geometry and visible pixels during a quality request (success=%s)', async success => {
    render(<ImageOverlay image={remote} onClose={vi.fn()} />);
    const { regular, candidate, frame } = await startUpgrade();
    expect(frame).toHaveAttribute('data-progressive-frame', 'true');
    expect(Number(new URL(candidate.src).searchParams.get('w'))).toBeGreaterThan(1080);
    const style = frame.getAttribute('style');
    expect(style).toContain('aspect-ratio');
    if (success) {
      Object.defineProperties(candidate, { naturalWidth: { value: 2400 }, naturalHeight: { value: 1600 } });
      fireEvent.load(candidate);
    } else fireEvent.error(candidate);
    await waitFor(() => expect(document.querySelector('img[data-quality-pending]')).toBeNull());
    expect(screen.getByAltText('Mountain')).toBe(success ? candidate : regular);
    expect(frame.getAttribute('style')).toBe(style);
    expect(screen.getByAltText('Mountain').parentElement).toBe(frame);
  });

  it('uses canonical URL for actions and does not retain an old picture across navigation', async () => {
    const onCopyLink = vi.fn();
    const actions = { onSaveToVault: vi.fn(), onOpenInBrowser: vi.fn(), onCopyLink, onDownload: vi.fn() };
    const { rerender } = render(<ImageOverlay image={remote} onClose={vi.fn()} remoteImageActions={actions} />);
    const { candidate } = await startUpgrade();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByText('Copy URL'));
    expect(onCopyLink).toHaveBeenCalledWith(remote.url);
    rerender(<ImageOverlay image={externalImage} onClose={vi.fn()} />);
    expect(screen.getByAltText('External image')).toHaveAttribute('src', externalImage.url);
    expect(screen.queryByAltText('Mountain')).toBeNull();
    expect(document.querySelector('img[data-quality-pending]')).toBeNull();
    fireEvent.load(candidate);
    expect(screen.getByAltText('External image')).toHaveAttribute('src', externalImage.url);
  });
});
