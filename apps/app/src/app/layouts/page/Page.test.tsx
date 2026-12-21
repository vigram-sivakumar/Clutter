// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';

import { Button } from '@components/button/Button';
import type { PageBannerConfig } from './PageBanner';

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createRef } from 'react';
import { Page, type PageFocusHandle } from './Page';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { ToastProvider } from '@components/toast/ToastProvider';
import { CoverSuppressedContext } from './CoverSuppressedContext';

afterEach(() => {
  cleanup();
});

function getTitle(): HTMLElement {
  return screen.getByRole('textbox');
}

function makeBodyFocusRef() {
  const focus = vi.fn();
  const focusAtNewLineAtStart = vi.fn();
  const focusAtPoint = vi.fn();
  const focusAtTop = vi.fn();
  return { current: { focus, focusAtNewLineAtStart, focusAtPoint, focusAtTop } };
}

function getDescription(): HTMLElement {
  const description = document.querySelector('.page-description [role="textbox"]');
  if (!description) {
    throw new Error('No editable description rendered');
  }
  return description as HTMLElement;
}

describe('Page — title autofocus', () => {
  it('autofocuses the title when it is editable and empty (missing)', () => {
    render(<Page title="" titleEditable body={<div />} />);

    expect(document.activeElement).toBe(getTitle());
  });

  it('does not autofocus when the title already has a meaningful value', () => {
    render(<Page title="Meeting Notes" titleEditable body={<div />} />);

    expect(document.activeElement).not.toBe(getTitle());
  });

  it('does not autofocus an empty title when it is not editable (e.g. a folder collection view)', () => {
    render(<Page title="" titleEditable={false} body={<div />} />);

    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('Page — cover layout placement', () => {
  it('defaults to Side: PageCover renders as a .page__document sibling, not inside .page__content', () => {
    render(<Page title="Note" body={<div />} coverImage="cover.png" />);

    const page = document.querySelector('.page')!;
    const content = document.querySelector('.page__content')!;
    const slot = page.querySelector(':scope > .page__cover-slot[data-layout="side"]')!;
    expect(slot.querySelector('.page__cover')).toBeInTheDocument();
    expect(content.querySelector('.page__cover')).toBeNull();
    expect(content.querySelector('.page__cover-slot')).toBeEmptyDOMElement();
  });

  it('Above: PageCover renders inside .page__content, immediately before .page__header', () => {
    render(
      <Page title="Note" body={<div />} coverImage="cover.png" coverLayout="above" />
    );

    const page = document.querySelector('.page')!;
    const content = document.querySelector('.page__content')!;
    const slot = content.firstElementChild!;
    expect(slot.matches('.page__cover-slot[data-layout="above"]')).toBe(true);
    expect(slot.querySelector('.page__cover')).toBeInTheDocument();
    expect(content.children[1]!.classList.contains('page__header')).toBe(true);
    expect(page.querySelector(':scope > .page__cover-slot[data-layout="side"]')).toBeEmptyDOMElement();
  });

  it('retains the loaded cover, image, controls and body across both placement changes', () => {
    const body = <div data-testid="retained-body" />;
    const ui = (coverLayout: 'side' | 'above', coverKey = 'note', coverHidden = false) => (
      <ToastProvider><Page title="Note" body={body} coverKey={coverKey}
        coverImage="cover.png" coverLayout={coverLayout} coverHidden={coverHidden}
        coverPositionAbove={25} coverPositionSide={75} onSetCoverLayout={vi.fn()} /></ToastProvider>
    );
    const { container, rerender } = render(ui('side'));
    const cover = container.querySelector('.page__cover')!;
    const image = cover.querySelector('img')!;
    const trigger = cover.querySelector('.page__cover__menu');
    const content = container.querySelector('.page__content')!;
    const retainedBody = screen.getByTestId('retained-body');
    const rightSlot = cover.closest('.page__cover-slot')!;
    const topSlot = content.querySelector('.page__cover-slot')!;
    fireEvent.load(image);
    expect(image.style.objectPosition).toBe('75% 50%');
    rerender(ui('above'));
    expect(content.querySelector('.page__cover')).toBe(cover);
    expect(cover.closest('.page__cover-slot')).toBe(topSlot);
    expect(rightSlot).toBeEmptyDOMElement();
    expect(cover.querySelector('img')).toBe(image);
    expect(cover.querySelector('.page__cover__menu')).toBe(trigger);
    expect(image.style.objectPosition).toBe('50% 25%');
    expect(screen.getByTestId('retained-body')).toBe(retainedBody);
    expect(container.querySelectorAll('.page__cover')).toHaveLength(1);
    rerender(ui('side'));
    expect(content.querySelector('.page__cover')).toBeNull();
    expect(container.querySelector('.page__cover')).toBe(cover);
    expect(cover.closest('.page__cover-slot')).toBe(rightSlot);
    expect(topSlot).toBeEmptyDOMElement();
    expect(cover.querySelector('img')).toBe(image);
    rerender(ui('side', 'note', true));
    expect(cover).toHaveAttribute('data-hidden');
    rerender(ui('above'));
    expect(cover.querySelector('img')).toBe(image);
    expect(cover).not.toHaveAttribute('data-hidden');
    rerender(ui('above', 'different-note'));
    expect(container.querySelector('.page__cover')).not.toBe(cover);
    expect(image.isConnected).toBe(false);
    expect(topSlot.isConnected).toBe(false);
    expect(rightSlot.isConnected).toBe(false);
  });

  it('keeps a decoded Unsplash image, its credit and a pending quality candidate across placement', async () => {
    const canonical = 'https://images.unsplash.com/photo-retained-placement?ixid=abc&w=4800';
    const credit = { name: 'Photographer', url: 'https://unsplash.com/@photographer' };
    const ui = (coverLayout: 'side' | 'above', coverImage?: string) => (
      <ToastProvider><Page title="Note" coverKey="note" coverLayout={coverLayout}
        coverImage={coverImage} coverCredit={credit} /></ToastProvider>
    );
    const { container, rerender } = render(ui('side', canonical));
    const visible = () => container.querySelector<HTMLImageElement>('img.page-cover__image:not([data-quality-pending])')!;
    const pending = () => container.querySelector<HTMLImageElement>('img[data-quality-pending]');
    const initial = visible();
    const attribution = container.querySelector('.page-cover__attribution');
    Object.defineProperties(initial, {
      naturalWidth: { value: 1080 }, naturalHeight: { value: 720 },
    });
    vi.spyOn(initial, 'getBoundingClientRect').mockReturnValue({ width: 2000, height: 200 } as DOMRect);
    fireEvent.load(initial);
    const candidate = pending()!;
    expect(candidate).not.toBeNull();
    Object.defineProperties(candidate, {
      naturalWidth: { value: 2400 }, naturalHeight: { value: 1600 },
    });
    let finish!: () => void;
    Object.defineProperty(candidate, 'decode', { value: () => new Promise<void>(resolve => { finish = resolve; }) });
    fireEvent.load(candidate);
    rerender(ui('above', canonical));
    expect(visible()).toBe(initial);
    expect(pending()).toBe(candidate);
    expect(container.querySelector('.page-cover__attribution')).toBe(attribution);
    await act(async () => finish());
    expect(visible()).toBe(candidate);
    expect(pending()).toBeNull();
    rerender(ui('side', canonical));
    expect(visible()).toBe(candidate);
    rerender(ui('side', 'replacement.png'));
    expect(visible()).not.toBe(candidate);
    expect(candidate.isConnected).toBe(false);
    rerender(ui('above'));
    expect(container.querySelector('.page__cover-slot')).toBeNull();
  });

  it('renders no cover element at all when there is no coverImage, regardless of coverLayout', () => {
    render(<Page title="Note" body={<div />} coverLayout="above" />);

    expect(document.querySelector('.page__cover')).toBeNull();
    expect(document.querySelector('.page__cover-slot')).toBeNull();
  });
});

describe('Page — image identity replacement', () => {
  it('keeps the same header control and cover overlap until the new image loads, fails or is removed', () => {
    const ui = (src?: string, scope = 'note') => (
      <ToastProvider><IdentityImageContext.Provider value={reference => reference}>
        <Page title="Note" coverKey={scope} body={<div />} coverImage="cover.png" coverLayout="above"
          iconImage={src} onSelectEmoji={vi.fn()} onUploadIcon={vi.fn()} />
      </IdentityImageContext.Provider></ToastProvider>
    );
    const { container, rerender } = render(ui('a.png'));
    const image = (src: string) => container.querySelector('img[src="' + src + '"]')!;
    const cover = () => container.querySelector('.page__cover')!;
    fireEvent.load(image('a.png'));
    const trigger = screen.getByRole('button', { name: 'Change icon' });
    expect(cover()).toHaveAttribute('data-emoji-overlap');
    rerender(ui('b.png'));
    expect(screen.getByRole('button', { name: 'Change icon' })).toBe(trigger);
    expect(cover()).toHaveAttribute('data-emoji-overlap');
    fireEvent.error(image('b.png'));
    expect(screen.getByText('Couldn’t load the new icon')).toBeInTheDocument();
    expect(image('a.png')).toHaveAttribute('data-thumbnail-retained');
    expect(cover()).toHaveAttribute('data-emoji-overlap');
    rerender(ui('c.png'));
    fireEvent.load(image('c.png'));
    expect(image('a.png')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change icon' })).toBe(trigger);
    expect(cover()).toHaveAttribute('data-emoji-overlap');
    rerender(ui(undefined));
    expect(screen.queryByRole('button', { name: 'Change icon' })).toBeNull();
    expect(cover()).not.toHaveAttribute('data-emoji-overlap');
    rerender(ui('d.png', 'other-note'));
    expect(cover()).not.toHaveAttribute('data-emoji-overlap');
  });
});

describe('Page — cover/emoji overlap attribute (Above layout, user emoji only)', () => {
  it('Above + cover + emoji: sets data-emoji-overlap on the cover', () => {
    render(
      <Page
        title="Note"
        body={<div />}
        coverImage="cover.png"
        coverLayout="above"
        emoji="🎉"
      />
    );

    expect(document.querySelector('.page__cover')).toHaveProperty(
      'dataset.emojiOverlap',
      'true'
    );
  });

  it('Above + cover + no emoji: does not set data-emoji-overlap', () => {
    render(<Page title="Note" body={<div />} coverImage="cover.png" coverLayout="above" />);

    expect(document.querySelector('.page__cover')).not.toHaveProperty(
      'dataset.emojiOverlap'
    );
  });

  it('Side + cover + emoji: the cover still gets the hasEmoji fact, but Side CSS never matches it (no .page__content ancestor)', () => {
    render(
      <Page title="Note" body={<div />} coverImage="cover.png" coverLayout="side" emoji="🎉" />
    );

    const cover = document.querySelector('.page__cover')!;
    // Only the Top slot applies overlap; the Right slot is outside the scrollport.
    expect(cover.closest('.page__cover-slot')!.parentElement!.classList.contains('page')).toBe(true);
    expect(document.querySelector('.page__content .page__cover')).toBeNull();
  });

  it('a system icon (not emoji) never sets data-emoji-overlap', () => {
    render(
      <Page
        title="Daily Note"
        body={<div />}
        coverImage="cover.png"
        coverLayout="above"
        icon="calendar"
      />
    );

    expect(document.querySelector('.page__cover')).not.toHaveProperty(
      'dataset.emojiOverlap'
    );
  });
});

describe('Page — title Enter advances focus to the body', () => {
  it('calls bodyFocusRef.focusAtNewLineAtStart() when Enter is pressed in the title', () => {
    const bodyFocusRef = makeBodyFocusRef();
    render(
      <Page title="" titleEditable body={<div />} bodyFocusRef={bodyFocusRef} />
    );

    const title = getTitle();
    title.textContent = 'My Title';
    fireEvent.input(title);
    fireEvent.keyDown(title, { key: 'Enter' });

    expect(bodyFocusRef.current.focusAtNewLineAtStart).toHaveBeenCalledTimes(1);
    expect(bodyFocusRef.current.focus).not.toHaveBeenCalled();
  });

  it('does not call bodyFocusRef.focusAtNewLineAtStart() on Escape', () => {
    const bodyFocusRef = makeBodyFocusRef();
    render(
      <Page title="" titleEditable body={<div />} bodyFocusRef={bodyFocusRef} />
    );

    const title = getTitle();
    title.textContent = 'My Title';
    fireEvent.input(title);
    fireEvent.keyDown(title, { key: 'Escape' });

    expect(bodyFocusRef.current.focusAtNewLineAtStart).not.toHaveBeenCalled();
  });

  it('does not throw when no bodyFocusRef is provided', () => {
    render(<Page title="" titleEditable body={<div />} />);

    const title = getTitle();
    expect(() => fireEvent.keyDown(title, { key: 'Enter' })).not.toThrow();
  });
});

describe('Page — non-editable title (e.g. a Daily Note, via titleEditable=false)', () => {
  it('renders the title as static text, not an editable textbox', () => {
    render(<Page title="Thursday, August 28" titleEditable={false} body={<div />} />);

    expect(screen.queryByRole('textbox')).toBeNull();
    const title = screen.getByText('Thursday, August 28');
    expect(title).not.toBeNull();
    expect(title.getAttribute('contenteditable')).toBeNull();
  });

  it('remains unchanged after typing', () => {
    render(<Page title="Thursday, August 28" titleEditable={false} body={<div />} />);

    const title = screen.getByText('Thursday, August 28');
    fireEvent.keyDown(title, { key: 'X' });
    fireEvent.keyPress(title, { key: 'X' });

    expect(title.textContent).toBe('Thursday, August 28');
    expect(screen.queryByText('Thursday, August 28X')).toBeNull();
  });

  it('remains unchanged after Backspace/Delete', () => {
    render(<Page title="Thursday, August 28" titleEditable={false} body={<div />} />);

    const title = screen.getByText('Thursday, August 28');
    fireEvent.keyDown(title, { key: 'Backspace' });
    fireEvent.keyDown(title, { key: 'Delete' });

    expect(title.textContent).toBe('Thursday, August 28');
  });

  it('remains unchanged after paste', () => {
    render(<Page title="Thursday, August 28" titleEditable={false} body={<div />} />);

    const title = screen.getByText('Thursday, August 28');
    fireEvent.paste(title, {
      clipboardData: { getData: () => 'hijacked title' },
    });

    expect(title.textContent).toBe('Thursday, August 28');
    expect(screen.queryByText('hijacked title')).toBeNull();
  });

  it('leaves the body editable even though the title is not', () => {
    render(
      <Page
        title="Thursday, August 28"
        titleEditable={false}
        body={<div data-testid="body" contentEditable suppressContentEditableWarning />}
      />
    );

    const body = screen.getByTestId('body');
    body.textContent = 'Some notes for today';
    fireEvent.input(body);

    expect(body.textContent).toBe('Some notes for today');
  });
});

describe('Page — title commit', () => {
  it('calls onTitleCommit with the typed value when Enter commits the title', () => {
    const onTitleCommit = vi.fn();
    render(
      <Page title="" titleEditable body={<div />} onTitleCommit={onTitleCommit} />
    );

    const title = getTitle();
    title.textContent = 'Test note';
    fireEvent.input(title);
    fireEvent.keyDown(title, { key: 'Enter' });

    expect(onTitleCommit).toHaveBeenCalledWith('Test note');
  });

  it('calls onTitleCommit on a plain blur with changed text, not just Enter', () => {
    const onTitleCommit = vi.fn();
    render(
      <Page title="" titleEditable body={<div />} onTitleCommit={onTitleCommit} />
    );

    const title = getTitle();
    title.textContent = 'Test note';
    fireEvent.input(title);
    fireEvent.blur(title);

    expect(onTitleCommit).toHaveBeenCalledWith('Test note');
  });

  it('does not call onTitleCommit on Escape', () => {
    const onTitleCommit = vi.fn();
    render(
      <Page title="" titleEditable body={<div />} onTitleCommit={onTitleCommit} />
    );

    const title = getTitle();
    title.textContent = 'Test note';
    fireEvent.input(title);
    fireEvent.keyDown(title, { key: 'Escape' });

    expect(onTitleCommit).not.toHaveBeenCalled();
  });

  it('does not throw when no onTitleCommit is provided (persisted-page branch today)', () => {
    render(<Page title="" titleEditable body={<div />} />);

    const title = getTitle();
    title.textContent = 'Test note';
    fireEvent.input(title);
    expect(() => fireEvent.blur(title)).not.toThrow();
  });
});

describe('Page — description visibility and autoFocus ("Add a description")', () => {
  it('renders no description at all when empty and the editor has not been requested', () => {
    render(<Page title="Meeting Notes" body={<div />} />);

    expect(document.querySelector('.page-description')).toBeNull();
  });

  it('renders an existing description even when the editor was never explicitly requested', () => {
    render(<Page title="Meeting Notes" description="Weekly sync" body={<div />} />);

    expect(document.querySelector('.page-description')).not.toBeNull();
  });

  it('renders an empty, editable description once showDescriptionEditor is set ("Add a description" was clicked)', () => {
    render(
      <Page
        title="Meeting Notes"
        descriptionEditable
        showDescriptionEditor
        body={<div />}
      />
    );

    expect(getDescription().textContent).toBe('');
  });

  it('autofocuses the description when the editor was just opened on an empty description', () => {
    render(
      <Page
        title="Meeting Notes"
        descriptionEditable
        showDescriptionEditor
        body={<div />}
      />
    );

    expect(document.activeElement).toBe(getDescription());
  });

  it('does not autofocus a description that already has content', () => {
    render(
      <Page
        title="Meeting Notes"
        description="Weekly sync"
        descriptionEditable
        showDescriptionEditor
        body={<div />}
      />
    );

    expect(document.activeElement).not.toBe(getDescription());
  });

  it('renders the description as static text when not editable', () => {
    render(<Page title="Meeting Notes" description="Weekly sync" body={<div />} />);

    expect(() => getDescription()).toThrow();
    expect(document.querySelector('.page-description')?.textContent).toBe(
      'Weekly sync'
    );
  });
});

describe('Page — description edit/flush/cancel (continuous channel)', () => {
  it('calls onDescriptionEdit on every keystroke', () => {
    const onDescriptionEdit = vi.fn();
    render(
      <Page
        title="Meeting Notes"
        descriptionEditable
        showDescriptionEditor
        onDescriptionEdit={onDescriptionEdit}
        body={<div />}
      />
    );

    const description = getDescription();
    description.textContent = 'Weekly sync';
    fireEvent.input(description);

    expect(onDescriptionEdit).toHaveBeenCalledWith('Weekly sync');
  });

  it('calls onDescriptionFlush on a plain blur, regardless of debounce state', () => {
    const onDescriptionFlush = vi.fn();
    render(
      <Page
        title="Meeting Notes"
        descriptionEditable
        showDescriptionEditor
        onDescriptionFlush={onDescriptionFlush}
        body={<div />}
      />
    );

    const description = getDescription();
    description.textContent = 'Weekly sync';
    fireEvent.input(description);
    fireEvent.blur(description);

    expect(onDescriptionFlush).toHaveBeenCalledTimes(1);
  });

  it('calls onDescriptionCancel on Escape, not onDescriptionFlush', () => {
    const onDescriptionFlush = vi.fn();
    const onDescriptionCancel = vi.fn();
    render(
      <Page
        title="Meeting Notes"
        descriptionEditable
        showDescriptionEditor
        onDescriptionFlush={onDescriptionFlush}
        onDescriptionCancel={onDescriptionCancel}
        body={<div />}
      />
    );

    const description = getDescription();
    description.textContent = 'Weekly sync';
    fireEvent.input(description);
    fireEvent.keyDown(description, { key: 'Escape' });

    expect(onDescriptionCancel).toHaveBeenCalledTimes(1);
    expect(onDescriptionFlush).not.toHaveBeenCalled();
  });

  it('calls onDescriptionCommit (discrete, draft branch) on Enter, not onDescriptionEdit', () => {
    const onDescriptionCommit = vi.fn();
    render(
      <Page
        title="My Draft"
        descriptionEditable
        showDescriptionEditor
        onDescriptionCommit={onDescriptionCommit}
        body={<div />}
      />
    );

    const description = getDescription();
    description.textContent = 'Weekly sync';
    fireEvent.input(description);
    fireEvent.keyDown(description, { key: 'Enter' });

    expect(onDescriptionCommit).toHaveBeenCalledWith('Weekly sync');
  });
});

describe('Page header neutral focus entry', () => {
  it('clicking passive space beside the icon parks focus before the existing header controls', () => {
    const { container } = render(<Page title="T" titleEditable emoji="📦" onSelectEmoji={vi.fn()} body={<div />} />);
    const header = container.querySelector<HTMLElement>('.page__header')!;
    fireEvent.click(header.querySelector('.page-header-controls')!);
    expect(document.activeElement).toBe(header);
    expect(header.tabIndex).toBe(-1);
    expect(header.querySelector('button')).toBe(screen.getByRole('button', { name: 'Change emoji' }));
  });

  it('does not steal focus from an editable title or an interactive control', () => {
    const action = vi.fn();
    const { container } = render(<Page title="T" titleEditable titleActions={<Button onClick={action}>Action</Button>} body={<div />} />);
    const title = getTitle();
    title.focus();
    fireEvent.click(title);
    expect(document.activeElement).toBe(title);
    const button = screen.getByRole('button', { name: 'Action' });
    button.focus();
    fireEvent.click(button);
    expect(action).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(button);
    expect(document.activeElement).not.toBe(container.querySelector('.page__header'));
  });
});

describe('Page body inert-space focus', () => {
  it('routes a mousedown on the body itself to bodyFocusRef.focusAtPoint and prevents the native blur', () => {
    const bodyFocusRef = makeBodyFocusRef();
    const { container } = render(<Page title="T" body={<div />} bodyFocusRef={bodyFocusRef} />);

    const body = container.querySelector('.page__body') as HTMLElement;
    const notPrevented = fireEvent.mouseDown(body, { clientX: 12, clientY: 34 });

    expect(bodyFocusRef.current.focusAtPoint).toHaveBeenCalledWith(12, 34);
    expect(notPrevented).toBe(false);
  });

  it("routes a mousedown on the body's direct wrapper child (the editor's padding) too", () => {
    const bodyFocusRef = makeBodyFocusRef();
    render(
      <Page title="T" body={<div data-testid="wrapper"><span /></div>} bodyFocusRef={bodyFocusRef} />
    );

    fireEvent.mouseDown(screen.getByTestId('wrapper'));
    expect(bodyFocusRef.current.focusAtPoint).toHaveBeenCalledTimes(1);
  });

  it('leaves a mousedown on anything deeper (text, buttons, widgets) alone', () => {
    const bodyFocusRef = makeBodyFocusRef();
    render(<Page title="T" body={<div><button data-testid="deep" /></div>} bodyFocusRef={bodyFocusRef} />);

    const notPrevented = fireEvent.mouseDown(screen.getByTestId('deep'));

    expect(bodyFocusRef.current.focusAtPoint).not.toHaveBeenCalled();
    expect(notPrevented).toBe(true);
  });

  it('does nothing without a body focus handle (e.g. a collection page)', () => {
    const { container } = render(<Page title="T" body={<div />} />);

    const notPrevented = fireEvent.mouseDown(container.querySelector('.page__body') as HTMLElement);
    expect(notPrevented).toBe(true);
  });
});

// One visual row per field (jsdom has no layout): the caret is always on both its first and last
// row, so every ArrowUp/ArrowDown crosses a boundary — what these tests exercise is which region
// the crossing lands in. Row-level "stay within the field" behaviour is EditableText's own tests'.
describe('Page vertical navigation: title → description → body', () => {
  const originalGetClientRects = Range.prototype.getClientRects;

  function stubSingleRow() {
    Range.prototype.getClientRects = function (this: Range) {
      return (this.startContainer instanceof Text
        ? [{ top: 0, bottom: 20, height: 20, left: 11, right: 11, width: 0, x: 11, y: 0 }]
        : []) as unknown as DOMRectList;
    };
  }

  afterEach(() => {
    Range.prototype.getClientRects = originalGetClientRects;
  });

  function setup(options: { description?: string } = {}) {
    stubSingleRow();
    const bodyFocusRef = makeBodyFocusRef();
    const pageFocusRef = createRef<PageFocusHandle>();
    const hasDescription = options.description !== undefined;
    render(
      <Page
        title="Title"
        titleEditable
        description={options.description}
        descriptionEditable={hasDescription}
        showDescriptionEditor={hasDescription}
        body={<div />}
        bodyFocusRef={bodyFocusRef}
        pageFocusRef={pageFocusRef}
      />
    );
    const fields = screen.getAllByRole('textbox');
    const [title, description] = fields as [HTMLElement, HTMLElement | undefined];
    return { title, description, bodyFocusRef, pageFocusRef };
  }

  function press(element: HTMLElement, key: 'ArrowUp' | 'ArrowDown') {
    const range = document.createRange();
    element.focus();
    range.selectNodeContents(element);
    range.collapse(true);
    if (element.firstChild) {
      range.setStart(element.firstChild, 0);
    }
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    return fireEvent.keyDown(element, { key });
  }

  it('title ArrowDown with no description goes straight to the body, carrying the caret x', () => {
    const { title, bodyFocusRef } = setup();

    press(title, 'ArrowDown');

    expect(bodyFocusRef.current.focusAtTop).toHaveBeenCalledTimes(1);
    expect(bodyFocusRef.current.focusAtTop).toHaveBeenCalledWith(11);
  });

  it('title ArrowDown with a description goes to the description, never skipping it', () => {
    const { title, description, bodyFocusRef } = setup({ description: 'About' });

    const notPrevented = press(title, 'ArrowDown');

    expect(document.activeElement).toBe(description);
    expect(bodyFocusRef.current.focusAtTop).not.toHaveBeenCalled();
    expect(notPrevented).toBe(false);
  });

  it('description ArrowDown goes to the body', () => {
    const { description, bodyFocusRef } = setup({ description: 'About' });

    press(description!, 'ArrowDown');

    expect(bodyFocusRef.current.focusAtTop).toHaveBeenCalledWith(11);
  });

  it('description ArrowUp goes back to the title', () => {
    const { title, description } = setup({ description: 'About' });

    press(description!, 'ArrowUp');

    expect(document.activeElement).toBe(title);
  });

  it('an empty (but shown) description is still a stop in the sequence', () => {
    const { title, description, bodyFocusRef } = setup({ description: '' });

    press(title, 'ArrowDown');
    expect(document.activeElement).toBe(description);

    press(description!, 'ArrowDown');
    expect(bodyFocusRef.current.focusAtTop).toHaveBeenCalledTimes(1);
  });

  it('the body leaves upward into the description when there is one (pageFocusRef)', () => {
    const { description, pageFocusRef } = setup({ description: 'About' });

    expect(pageFocusRef.current!.focusAboveBody(42)).toBe(true);
    expect(document.activeElement).toBe(description);
  });

  it('the body leaves upward straight into the title when there is no description', () => {
    const { title, pageFocusRef } = setup();

    expect(pageFocusRef.current!.focusAboveBody(42)).toBe(true);
    expect(document.activeElement).toBe(title);
  });

  it('with no editable title or description above, leaving the body upward reports false', () => {
    stubSingleRow();
    const pageFocusRef = createRef<PageFocusHandle>();
    render(<Page title="Read-only" body={<div />} bodyFocusRef={makeBodyFocusRef()} pageFocusRef={pageFocusRef} />);

    expect(pageFocusRef.current!.focusAboveBody(0)).toBe(false);
  });

  it('a static (Daily Note) title is a navigation boundary: nothing above the description to enter, and never made editable', () => {
    stubSingleRow();
    const pageFocusRef = createRef<PageFocusHandle>();
    render(
      <Page
        title="Thursday, August 28"
        titleEditable={false}
        description="About"
        descriptionEditable
        showDescriptionEditor
        body={<div />}
        bodyFocusRef={makeBodyFocusRef()}
        pageFocusRef={pageFocusRef}
      />
    );
    const [description] = screen.getAllByRole('textbox') as [HTMLElement];
    const title = document.querySelector<HTMLElement>('.page-title')!;

    // ArrowUp from the description has no editable region above it: the key is left to the browser.
    expect(press(description, 'ArrowUp')).toBe(true);
    expect(title.contains(document.activeElement)).toBe(false);

    // Leaving the body upward lands on the description, never on the title.
    expect(pageFocusRef.current!.focusAboveBody(0)).toBe(true);
    expect(document.activeElement).toBe(description);
    expect(title.querySelector('[contenteditable], [role="textbox"], input, textarea')).toBeNull();
  });

  it('ArrowUp from the title (nothing above) and ArrowDown with no body are left to the browser', () => {
    stubSingleRow();
    render(<Page title="Title" titleEditable body={<div />} />);
    const title = getTitle();

    expect(press(title, 'ArrowUp')).toBe(true);
    expect(press(title, 'ArrowDown')).toBe(true);
  });
});

describe('Page — responsive cover suppression', () => {
  function renderSuppressed(props: { coverLayout?: 'above' | 'side'; coverHidden?: boolean }) {
    render(
      <CoverSuppressedContext.Provider value>
        <Page title="Note" body={<div />} coverImage="cover.png" {...props} />
      </CoverSuppressedContext.Provider>
    );
    return document.querySelector('.page__cover') as HTMLElement;
  }

  it('hides a Side cover when the layout suppresses it', () => {
    expect(renderSuppressed({ coverLayout: 'side' }).dataset.hidden).toBe('true');
  });

  it('defaults to Side, so it is suppressed too', () => {
    expect(renderSuppressed({}).dataset.hidden).toBe('true');
  });

  it('never hides an Above cover for the layout suppression', () => {
    expect(renderSuppressed({ coverLayout: 'above' }).dataset.hidden).toBeUndefined();
  });

  it('still hides an Above cover the note itself has hidden', () => {
    expect(renderSuppressed({ coverLayout: 'above', coverHidden: true }).dataset.hidden).toBe('true');
  });
});

describe('Page — ⇧⌘C Toggle cover image', () => {
  const press = (init: KeyboardEventInit = {}) =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyC',
        key: 'c',
        metaKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
        ...init,
      })
    );

  async function renderWithShortcuts(props: Partial<Parameters<typeof Page>[0]>) {
    const { ShortcutsProvider } = await import('@app/shortcuts/ShortcutsProvider');
    const onHideCoverImage = vi.fn();
    const onShowCoverImage = vi.fn();
    render(
      <ShortcutsProvider>
        <Page
          title="Note"
          body={<div />}
          coverImage="cover.png"
          onHideCoverImage={onHideCoverImage}
          onShowCoverImage={onShowCoverImage}
          {...props}
        />
      </ShortcutsProvider>
    );
    return { onHideCoverImage, onShowCoverImage };
  }

  beforeEach(() => void vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel'));
  afterEach(() => void vi.restoreAllMocks());

  it('hides a visible cover with the cover’s own hide handler', async () => {
    const { onHideCoverImage, onShowCoverImage } = await renderWithShortcuts({ coverHidden: false });
    press();
    expect(onHideCoverImage).toHaveBeenCalledOnce();
    expect(onShowCoverImage).not.toHaveBeenCalled();
  });

  it('shows a hidden cover with the cover’s own show handler', async () => {
    const { onHideCoverImage, onShowCoverImage } = await renderWithShortcuts({ coverHidden: true });
    press();
    expect(onShowCoverImage).toHaveBeenCalledOnce();
    expect(onHideCoverImage).not.toHaveBeenCalled();
  });

  it('does nothing when the page has no cover', async () => {
    const { onHideCoverImage, onShowCoverImage } = await renderWithShortcuts({ coverImage: undefined });
    press();
    expect(onHideCoverImage).not.toHaveBeenCalled();
    expect(onShowCoverImage).not.toHaveBeenCalled();
  });

  it('does nothing when the cover is not editable (an archived note)', async () => {
    const { onHideCoverImage, onShowCoverImage } = await renderWithShortcuts({ coverEditable: false });
    press();
    expect(onHideCoverImage).not.toHaveBeenCalled();
    expect(onShowCoverImage).not.toHaveBeenCalled();
  });

  it('is not ⌘C (Copy), ⇧C, ⌥⌘C or ⌃⌘C', async () => {
    const { onHideCoverImage } = await renderWithShortcuts({});
    press({ shiftKey: false });
    press({ metaKey: false });
    press({ altKey: true });
    press({ ctrlKey: true });
    expect(onHideCoverImage).not.toHaveBeenCalled();
  });
});

describe('Page — the existing show / hide cover controls', () => {
  // Opening the menus below lays out an overlay, which needs a ResizeObserver (jsdom has none).
  class ResizeObserverMock {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  }
  beforeEach(() => void vi.stubGlobal('ResizeObserver', ResizeObserverMock));
  afterEach(() => void vi.unstubAllGlobals());

  it('the header’s More-actions “Show cover image” shows a hidden cover', () => {
    const onShowCoverImage = vi.fn();
    const onHideCoverImage = vi.fn();
    render(
      <Page title="Note" body={<div />} coverImage="cover.png" coverHidden onShowCoverImage={onShowCoverImage} onHideCoverImage={onHideCoverImage} />
    );
    fireEvent.click(document.querySelector('header [aria-label="More actions"]') as HTMLElement);
    fireEvent.click(screen.getByText('Show cover image'));
    expect(onShowCoverImage).toHaveBeenCalledOnce();
    expect(onHideCoverImage).not.toHaveBeenCalled();
  });

  it('the cover’s own Hide menu item hides a visible cover', () => {
    const onHideCoverImage = vi.fn();
    render(<Page title="Note" body={<div />} coverImage="cover.png" onHideCoverImage={onHideCoverImage} />);
    fireEvent.click(document.querySelector('.page__cover [aria-label="More actions"]') as HTMLElement);
    fireEvent.click(screen.getByText('Hide'));
    expect(onHideCoverImage).toHaveBeenCalledOnce();
  });
});


describe('Page — banner contract', () => {
  const notice: PageBannerConfig = {
    message: '2 notes found in Assets',
    actions: <Button size="small" variant="outline">Move to Inbox</Button>,
  };
  const restore = vi.fn();
  const danger: PageBannerConfig = {
    message: 'This has been archived',
    variant: 'danger',
    actions: <Button size="small" variant="outline" onClick={restore}>Restore</Button>,
  };
  const getBanner = () => document.querySelector('.page__content > .page-banner');
  const title = () => document.querySelector('.page-title-section')!;

  it.each([
    { coverLayout: 'side' as const, coverImage: undefined, coverHidden: false, layout: 'full-width' },
    { coverLayout: 'side' as const, coverImage: 'c.png', coverHidden: false, layout: 'full-width' },
    { coverLayout: 'above' as const, coverImage: 'c.png', coverHidden: false, layout: 'inset' },
    { coverLayout: 'above' as const, coverImage: 'c.png', coverHidden: true, layout: 'full-width' },
    { coverLayout: 'above' as const, coverImage: undefined, coverHidden: false, layout: 'full-width' },
  ])('shares geometry for both variants: $coverLayout/$coverImage/$coverHidden', ({ layout, ...cover }) => {
    const { rerender } = render(<Page title="Assets folder" body={<div />} banner={notice} {...cover} />);
    const banner = getBanner()!;
    expect(banner.classList.contains('page-banner--' + layout)).toBe(true);
    expect(banner.classList.contains('page-banner--neutral')).toBe(true);
    expect(document.querySelector('.page__content')!.firstElementChild).toBe(banner);
    expect(document.querySelector('.topbar .page-banner')).toBeNull();
    const content = banner.querySelector(':scope > .page-banner__content')!;
    expect(content.querySelector(':scope > .page-banner__message')?.textContent).toBe(notice.message);
    expect(content.querySelector(':scope > .page-banner__actions > button')?.textContent).toBe('Move to Inbox');
    expect((screen.getByRole('button', { name: 'Move to Inbox' }) as HTMLButtonElement).disabled).toBe(false);
    expect(title().classList.contains('page-title-section--banner-no-above-cover')).toBe(layout === 'full-width');

    rerender(<Page title="Assets folder" body={<div />} banner={danger} {...cover} />);
    expect(getBanner()).toBe(banner);
    expect(getBanner()?.classList.contains('page-banner--danger')).toBe(true);
    expect(getBanner()?.classList.contains('page-banner--' + layout)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Move to Inbox' })).toBeNull();
    restore.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(restore).toHaveBeenCalledOnce();

    rerender(<Page title="Assets folder" body={<div />} {...cover} />);
    expect(getBanner()).toBeNull();
    expect(title().classList.contains('page-title-section--banner-no-above-cover')).toBe(false);
  });

  it('supports a message alone and an arbitrary action slot', () => {
    const { rerender } = render(<Page title="Note" banner={{ message: 'Read-only' }} />);
    expect(getBanner()?.querySelector('.page-banner__actions')).toBeNull();
    rerender(<Page title="Note" banner={{
      message: 'Changes detected',
      actions: <><Button size="small" variant="outline">Review</Button><Button size="small" variant="ghost">Dismiss</Button></>,
    }} />);
    expect(getBanner()?.querySelectorAll('.page-banner__actions > button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Review' }).classList.contains('button--outline')).toBe(true);
    expect(screen.getByRole('button', { name: 'Dismiss' }).classList.contains('button--ghost')).toBe(true);
  });
});


describe('Page — navigation owns scroll reset', () => {
  it('resets both axes only on a different destination, not ordinary rerenders', () => {
    const ui = (key: string, title = 'Same title') => <Page navigationKey={key} title={title} body={<div />} />;
    const { rerender } = render(ui('page:a'));
    const scrollport = document.querySelector<HTMLElement>('.page__content')!;
    scrollport.scrollTop = 409;
    scrollport.scrollLeft = 17;
    rerender(ui('page:a', 'Renamed'));
    expect(scrollport.scrollTop).toBe(409);
    expect(scrollport.scrollLeft).toBe(17);
    for (const key of ['page:b', 'folder:a', 'view:assets', 'view:tasks-all', 'view:tasks-unscheduled', 'tag:a', 'tag:b', 'page:a']) {
      rerender(ui(key));
      expect(document.querySelector('.page__content')).toBe(scrollport);
      expect(scrollport.scrollTop).toBe(0);
      expect(scrollport.scrollLeft).toBe(0);
      scrollport.scrollTop = 300;
      scrollport.scrollLeft = 20;
    }
  });
});
