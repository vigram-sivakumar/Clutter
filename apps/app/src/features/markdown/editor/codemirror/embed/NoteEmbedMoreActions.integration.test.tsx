// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { getImageUiState } from '../image/imageUiState';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkdownEditor } from '../../MarkdownEditor';
import type { ResolveEmbedImage } from './embedImageResolution';
import type { ResolveEmbedPdf } from '../pdf/embedPdfResolution';
import type { PageEmbedResolution, ResolvePageEmbed } from '../../../render/blocks/pageEmbedResolution';

const declineImage: ResolveEmbedImage = () => ({ status: 'unresolved', alt: '' });
const declinePdf: ResolveEmbedPdf = () => ({ status: 'non-pdf' });

function resolverFor(pages: Record<string, PageEmbedResolution>): ResolvePageEmbed {
  return (path) => pages[path] ?? { status: 'unresolved', displayLabel: path };
}

function findMenuItem(label: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (el) => el.textContent === label
    ) ?? null
  );
}

function openMoreActionsMenu() {
  const button = document.querySelector<HTMLButtonElement>('.cm-note-embed [aria-label="More actions"]')!;
  fireEvent.mouseDown(button);
  fireEvent.click(button);
}

// jsdom has no real ResizeObserver — needed by Overlay's own positioning
// hook (`useOverlayPosition.ts`), same stub `MarkdownEditor.test.tsx`'s
// image-overlay tests already establish for exactly this gap.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  );
});

afterEach(() => {
  cleanup();
});

describe('Note embed "More actions" — Turn into WikiLink / Remove', () => {
  it.each(['button', 'pointer'] as const)('a locked note exposes only live source location actions via %s', trigger => {
    const reveal = vi.fn();
    const onEdit = vi.fn();
    let allowed = true;
    const props = { pageId: 'locked-note', markdown: '![[Other Note]]', readOnly: true,
      canAccessLockedMedia: () => allowed, resolveEmbedImage: declineImage, resolveEmbedPdf: declinePdf,
      onRevealPageInFinder: reveal, onEdit,
      resolvePageEmbed: resolverFor({ 'Other Note': { status: 'resolved', pageId: 'page-other',
        title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null } }) };
    const { rerender } = render(<MarkdownEditor {...props} presentationRevision={1} />);
    const card = document.querySelector<HTMLElement>('.cm-note-embed')!;
    const button = card.querySelector<HTMLElement>('[aria-label="More actions"]')!;
    expect(button.dataset.lockedMediaMenu).toBe('true');
    const group = button.closest('.cm-note-embed__controls.button-group--raised')!;
    const hiddenGroup = ".cm-content[contenteditable='false'] .cm-note-embed__controls:not(:has(> .cm-note-embed-control--menu[data-locked-media-menu='true']))";
    expect(group).not.toBeNull();
    expect(group.matches(hiddenGroup)).toBe(false);
    const open = () => trigger === 'button' ? fireEvent.click(button) : fireEvent.contextMenu(card, { clientX: 72, clientY: 84 });
    open();
    expect([...document.querySelectorAll('[role="menuitem"]')].map(el => el.textContent)).toEqual(['Reveal in Finder']);
    fireEvent.click(findMenuItem('Reveal in Finder')!);
    expect(reveal).toHaveBeenCalledWith('page-other');
    open();
    allowed = false;
    fireEvent.click(findMenuItem('Reveal in Finder')!);
    expect(reveal).toHaveBeenCalledTimes(1);
    rerender(<MarkdownEditor {...props} presentationRevision={2} />);
    expect(button.dataset.lockedMediaMenu).toBe('false');
    expect(group.matches(hiddenGroup)).toBe(true);
    open();
    expect(findMenuItem('Reveal in Finder')).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('uses the same menu at a pointer or the actual trigger, including from passive nested content', () => {
    render(<MarkdownEditor pageId="test-page" markdown="![[Other Note]]"
      resolveEmbedImage={declineImage} resolveEmbedPdf={declinePdf}
      resolvePageEmbed={resolverFor({ 'Other Note': { status: 'resolved', pageId: 'page-other',
        title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null } })} />);
    openMoreActionsMenu();
    const labels = () => Array.from(document.querySelectorAll('[role="menuitem"]')).map(el => el.textContent);
    const buttonLabels = labels();
    fireEvent.keyDown(document, { key: 'Escape' });
    const card = document.querySelector('.cm-note-embed')!;
    const selectedView = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(selectedView.state)).toBe(false);
    expect(document.activeElement).not.toBe(selectedView.contentDOM);
    const trigger = card.querySelector('[aria-label="More actions"]')!;
    fireEvent.contextMenu(card.querySelector('.cm-note-embed__content')!, { clientX: 114, clientY: 82 });
    expect(labels()).toEqual(buttonLabels);
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    const point = document.querySelector<HTMLElement>('[data-menu-point]')!;
    expect(point.style.left).toBe('114px');
    expect(point.style.top).toBe('82px');
    expect(card.querySelector('[aria-label="More actions"]')).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(inSemanticBlockMode(view.state)).toBe(false);
    expect(document.activeElement).not.toBe(view.contentDOM);
  });

  it.each(['button', 'pointer'])('reveals the source page in Finder via %s without editing the occurrence', trigger => {
    const onRevealPageInFinder = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown="![[Other Note]]"
      resolveEmbedImage={declineImage} resolveEmbedPdf={declinePdf} onRevealPageInFinder={onRevealPageInFinder}
      resolvePageEmbed={resolverFor({ 'Other Note': { status: 'resolved', pageId: 'page-other',
        title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null } })} />);
    const card = document.querySelector('.cm-note-embed')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    if (trigger === 'button') openMoreActionsMenu();
    else fireEvent.contextMenu(card, { clientX: 90, clientY: 100 });
    const item = findMenuItem('Reveal in Finder');
    expect(item).not.toBeNull();
    fireEvent.click(item!);
    expect(onRevealPageInFinder).toHaveBeenCalledWith('page-other');
    expect(view.state.doc.toString()).toBe('![[Other Note]]');
  });

  it('reveals the note in Clutter through the same resolved source identity', () => {
    const onRevealInClutter = vi.fn();
    render(<MarkdownEditor pageId="test-page" markdown="![[Other Note]]"
      resolveEmbedImage={declineImage} resolveEmbedPdf={declinePdf}
      canRevealInClutter={() => true} onRevealInClutter={onRevealInClutter}
      resolvePageEmbed={resolverFor({ 'Other Note': { status: 'resolved', pageId: 'page-other',
        title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null } })} />);
    openMoreActionsMenu();
    const item = findMenuItem('Reveal in Clutter');
    expect(item).not.toBeNull();
    fireEvent.click(item!);
    expect(onRevealInClutter).toHaveBeenCalledWith({ kind: 'page', id: 'page-other' });
  });

  it('lists Edit source and Turn into WikiLink, then a divider, then Remove', () => {
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown="![[Other Note]]"
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={declinePdf}
        resolvePageEmbed={resolverFor({
          'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
        })}
      />
    );
    openMoreActionsMenu();

    const menu = document.querySelector('[role="menu"]')!;
    const labels = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(['Edit source', 'Turn into WikiLink', 'Remove']);

    const children = Array.from(menu.children);
    const removeIndex = children.findIndex((el) => el.textContent === 'Remove');
    expect(children[removeIndex - 1]?.getAttribute('role')).toBe('separator');
  });

  it.each(['button', 'pointer'])('reveals and hides the exact resolved note source from %s menu without editing Markdown', trigger => {
    const markdown = '![[Other Note]]';
    const onEdit = vi.fn();
    render(<MarkdownEditor pageId="source-menu" markdown={markdown} onEdit={onEdit}
      resolveEmbedImage={declineImage} resolveEmbedPdf={declinePdf}
      resolvePageEmbed={resolverFor({ 'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null } })} />);
    const card = document.querySelector<HTMLElement>('.cm-note-embed')!;
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(card.querySelector('[aria-label="Edit source"]')).toBeNull();
    expect(card.querySelector('[aria-label="Expand"]')).toBeNull();
    if (trigger === 'pointer') fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    else openMoreActionsMenu();
    fireEvent.click(findMenuItem('Edit source')!);
    expect(view.state.doc.toString()).toBe(markdown);
    expect(view.state.selection.main.head).toBe(markdown.length);
    expect(getImageUiState(view.state, 0, markdown.length).revealed).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
    openMoreActionsMenu();
    fireEvent.click(findMenuItem('Hide source')!);
    expect(getImageUiState(view.state, 0, markdown.length).revealed).toBe(false);
    expect(view.state.doc.toString()).toBe(markdown);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('Turn into WikiLink converts ![[Note]] into [[Note]] in the current note, and never opens/navigates to the source note', () => {
    const onEdit = vi.fn();
    const onOpenPage = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={`Before\n\n![[Other Note]]\n\nAfter`}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={declinePdf}
        resolvePageEmbed={resolverFor({
          'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
        })}
        onEdit={onEdit}
        onOpenPage={onOpenPage}
      />
    );
    openMoreActionsMenu();

    fireEvent.click(findMenuItem('Turn into WikiLink')!);

    expect(onEdit).toHaveBeenCalledWith('Before\n\n[[Other Note]]\n\nAfter');
    expect(onOpenPage).not.toHaveBeenCalled();
  });

  it.each([
    ['Before\n\n![[Other Note]]\n\nAfter', 'Before\n\nAfter'],
    ['- [x] Task\n[[Leading]]\n![[Other Note]]\nTrailing', '- [x] Task\n[[Leading]]\nTrailing'],
  ])('Remove strips only the embed reference from the current note (%j), and never opens/navigates to the source note', (markdown, expected) => {
    const onEdit = vi.fn();
    const onOpenPage = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown={markdown}
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={declinePdf}
        resolvePageEmbed={resolverFor({
          'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
        })}
        onEdit={onEdit}
        onOpenPage={onOpenPage}
      />
    );
    openMoreActionsMenu();

    fireEvent.click(findMenuItem('Remove')!);

    expect(onEdit).toHaveBeenCalledWith(expected);
    expect(onOpenPage).not.toHaveBeenCalled();
  });

  it('opening the menu sets [data-menu-open] on the card, keeping .cm-note-embed__controls visible the way Image\'s own size menu keeps .cm-media-controls visible — parity with Image/PDF\'s "controls stay visible while More actions is open" behavior', () => {
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown="![[Other Note]]"
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={declinePdf}
        resolvePageEmbed={resolverFor({
          'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
        })}
      />
    );
    const card = document.querySelector('.cm-note-embed')!;
    expect(card.getAttribute('data-menu-open')).toBe('false');

    const buttonBeforeOpen = document.querySelector<HTMLButtonElement>(
      '.cm-note-embed [aria-label="More actions"]'
    )!;
    openMoreActionsMenu();

    const buttonAfterOpen = document.querySelector<HTMLButtonElement>(
      '.cm-note-embed [aria-label="More actions"]'
    )!;
    // Same identity-preserving-mutation guarantee Image's own regression
    // test asserts — the button/card are mutated in place, never swapped.
    expect(buttonAfterOpen).toBe(buttonBeforeOpen);
    expect(buttonAfterOpen.isConnected).toBe(true);
    expect(buttonAfterOpen.getAttribute('aria-expanded')).toBe('true');
    expect(buttonAfterOpen.getAttribute('aria-haspopup')).toBe('menu');
    expect(buttonAfterOpen.classList.contains('button--ghost')).toBe(true);
    expect(buttonAfterOpen.closest('.button-group--raised')).not.toBeNull();
    expect(buttonAfterOpen.classList.contains('cm-media-control--active')).toBe(true);
    expect(buttonAfterOpen.closest('.cm-note-embed')?.getAttribute('data-menu-open')).toBe('true');
  });

  it('closing the menu clears [data-menu-open] without touching the button/card identity', () => {
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown="![[Other Note]]"
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={declinePdf}
        resolvePageEmbed={resolverFor({
          'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
        })}
      />
    );
    openMoreActionsMenu();
    const card = document.querySelector('.cm-note-embed')!;
    const button = document.querySelector<HTMLButtonElement>('.cm-note-embed [aria-label="More actions"]')!;

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.querySelector('.cm-note-embed [aria-label="More actions"]')).toBe(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.classList.contains('cm-media-control--active')).toBe(false);
    expect(card.getAttribute('data-menu-open')).toBe('false');
  });

  it('neither Turn into WikiLink nor Remove ever calls onOpenPage — the source note is never opened, navigated to, or otherwise touched', () => {
    const onOpenPage = vi.fn();
    render(
      <MarkdownEditor
        pageId="test-page"
        markdown="![[Other Note]]"
        resolveEmbedImage={declineImage}
        resolveEmbedPdf={declinePdf}
        resolvePageEmbed={resolverFor({
          'Other Note': { status: 'resolved', pageId: 'page-other', title: 'Other Note', markdown: 'Body.', icon: 'note', emoji: null },
        })}
        onOpenPage={onOpenPage}
      />
    );

    openMoreActionsMenu();
    fireEvent.click(findMenuItem('Remove')!);

    expect(onOpenPage).not.toHaveBeenCalled();
  });
});

describe('Invalid embed action menus', () => {
  const menuLabels = () => Array.from(document.querySelectorAll('[role="menuitem"]')).map(el => el.textContent);
  function openInvalidCard(selector: string, pointer = true) {
    const card = document.querySelector<HTMLElement>(selector)!;
    expect(card).not.toBeNull();
    if (pointer) fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    else fireEvent.click(card.querySelector('[aria-label="More actions"]')!);
    return card;
  }

  it.each(['missing.png', 'missing.pdf', 'unsupported.xyz'])('offers only source editing and occurrence removal for %s without a loadable resource', target => {
    const markdown = `Before\n\n![[${target}]]\n\nAfter`;
    render(<MarkdownEditor pageId="invalid-asset" markdown={markdown} resolveEmbedImage={declineImage}
      resolveEmbedPdf={path => path.endsWith('.pdf') ? { status: 'unresolved', title: path } : { status: 'non-pdf' }}
      resolvePageEmbed={resolverFor({})} />);
    const card = openInvalidCard('.cm-invalid-embed', false);
    expect(menuLabels()).toEqual(['Edit source', 'Remove']);
    fireEvent.keyDown(document, { key: 'Escape' });
    const dismissedView = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(dismissedView.state)).toBe(false);
    expect(document.activeElement).not.toBe(dismissedView.contentDOM);
    openInvalidCard('.cm-invalid-embed');
    expect(menuLabels()).toEqual(['Edit source', 'Remove']);
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    fireEvent.click(findMenuItem('Remove')!);
    // The pointer menu selected the canonical atom. Its removal preserves
    // intentional blanks, unlike the standalone nonsemantic cleanup path.
    expect(view.state.doc.toString()).toBe('Before\n\n\nAfter');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it('explicit source editing from an invalid pointer menu reveals the exact occurrence without editing Markdown', () => {
    const markdown = '![[unsupported.xyz]]';
    render(<MarkdownEditor pageId="invalid-source" markdown={markdown} resolveEmbedImage={declineImage}
      resolveEmbedPdf={declinePdf} />);
    const card = openInvalidCard('.cm-invalid-embed');
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    fireEvent.click(findMenuItem('Edit source')!);
    expect(view.state.doc.toString()).toContain(markdown);
    expect(getImageUiState(view.state, 0, markdown.length).revealed).toBe(true);
    expect(inSemanticBlockMode(view.state)).toBe(false);
  });

  it('a missing note without an admitted create callback retains its shared recovery menu and can convert to a WikiLink', () => {
    const markdown = '![[Missing note]]';
    render(<MarkdownEditor pageId="missing-no-create" markdown={markdown} resolveEmbedImage={declineImage}
      resolveEmbedPdf={declinePdf} resolvePageEmbed={resolverFor({
        'Missing note': { status: 'unresolved', displayLabel: 'Missing note', creatable: true },
      })} />);
    const card = document.querySelector<HTMLElement>('.cm-note-embed--missing.cm-invalid-embed')!;
    expect(card).not.toBeNull();
    expect(card.querySelector('button[aria-label="Create note"]')).toBeNull();
    expect(card.querySelector('.cm-invalid-embed__controls button[aria-label="More actions"]')).not.toBeNull();
    openInvalidCard('.cm-note-embed--missing.cm-invalid-embed');
    expect(menuLabels()).toEqual(['Edit source', 'Turn into WikiLink', 'Remove']);
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(card.dataset.menuOpen).toBe('true');
    fireEvent.click(findMenuItem('Turn into WikiLink')!);
    expect(view.state.doc.toString()).toBe('[[Missing note]]');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it('gives a creatable missing note one permanently placed Create action, with no embed menu', async () => {
    let complete!: () => void;
    const pending = new Promise<void>(resolve => { complete = resolve; });
    const create = vi.fn(() => pending);
    const markdown = '![[Missing note]]';
    render(<MarkdownEditor pageId="missing-note" markdown={markdown} resolveEmbedImage={declineImage}
      resolveEmbedPdf={declinePdf} resolvePageEmbed={resolverFor({
        'Missing note': { status: 'unresolved', displayLabel: 'Missing note', creatable: true, create },
      })} />);
    const card = document.querySelector<HTMLElement>('.cm-note-embed--missing.cm-invalid-embed')!;
    const button = card.querySelector<HTMLButtonElement>('.cm-invalid-embed__row > .cm-invalid-embed__controls.cm-embed-controls--always-visible > button[aria-label="Create note"]')!;
    expect(button).not.toBeNull();
    expect(card.querySelectorAll('button')).toHaveLength(1);
    expect(card.querySelector('.cm-note-embed__header, .cm-note-embed__missing-body, .cm-note-embed__content')).toBeNull();
    expect(card.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Note doesn’t exist yet');
    expect(create).not.toHaveBeenCalled();
    fireEvent.contextMenu(card, { clientX: 83, clientY: 102 });
    expect(menuLabels()).not.toContain('Create note');
    expect(menuLabels()).not.toContain('Edit source');
    expect(menuLabels()).not.toContain('Turn into WikiLink');
    expect(menuLabels()).not.toContain('Remove');
    fireEvent.click(button);
    expect(create).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Creating…');
    fireEvent.click(button);
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => { complete(); await pending; });
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Create');
    expect(card.querySelectorAll('button')).toHaveLength(1);
    const view = EditorView.findFromDOM(card.closest('.cm-editor') as HTMLElement)!;
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it('converts a circular embed through the existing note occurrence transaction, without Create or Retry', () => {
    const markdown = 'Before\n\n![[Self]]\n\nAfter';
    render(<MarkdownEditor pageId="self" markdown={markdown} resolveEmbedImage={declineImage}
      resolveEmbedPdf={declinePdf} resolvePageEmbed={resolverFor({
        Self: { status: 'resolved', pageId: 'self', title: 'Self', markdown, icon: 'note', emoji: null },
      })} />);
    const card = openInvalidCard('.cm-invalid-embed');
    expect(card.querySelector('.cm-invalid-embed__title')?.textContent).toBe('Self');
    expect(card.querySelector('.cm-invalid-embed__source')?.textContent).toBe('Circular embed');
    expect(menuLabels()).toEqual(['Edit source', 'Turn into WikiLink', 'Remove']);
    const view = EditorView.findFromDOM(card.closest<HTMLElement>('.cm-editor')!)!;
    fireEvent.click(findMenuItem('Turn into WikiLink')!);
    expect(view.state.doc.toString()).toBe('Before\n\n[[Self]]\n\nAfter');
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(markdown);
  });

  it('refuses the same mutating menu in a read-only root', () => {
    render(<MarkdownEditor pageId="locked-invalid" markdown="![[missing.png]]" readOnly
      resolveEmbedImage={declineImage} resolveEmbedPdf={declinePdf} />);
    const card = document.querySelector<HTMLElement>('.cm-invalid-embed')!;
    expect(card).not.toBeNull();
    fireEvent.contextMenu(card);
    expect(menuLabels()).not.toContain('Edit source');
    expect(menuLabels()).not.toContain('Remove');
    const button = card.querySelector('[aria-label="More actions"]');
    if (button) fireEvent.click(button);
    expect(menuLabels()).not.toContain('Remove');
  });
});
