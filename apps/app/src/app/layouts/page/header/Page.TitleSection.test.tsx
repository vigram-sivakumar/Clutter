// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { PageTitleSection } from './Page.TitleSection';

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

describe('PageTitleSection — PageHeaderControls wiring', () => {
  it('renders the More actions button while it has something to offer, with or without an emoji', () => {
    const { rerender } = render(<PageTitleSection title="Untitled" onEditDescription={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument();

    rerender(<PageTitleSection title="Untitled" emoji="📌" onEditDescription={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument();
  });

  it('renders no More actions button when it has nothing to offer — never an empty menu', () => {
    render(<PageTitleSection title="Untitled" emoji="📌" hasDescription onEditDescription={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  });

  it('renders the emoji button only when an emoji is supplied', () => {
    const { rerender } = render(<PageTitleSection title="Untitled" />);
    expect(screen.queryByRole('button', { name: 'Change emoji' })).not.toBeInTheDocument();

    rerender(<PageTitleSection title="Untitled" emoji="📌" onSelectEmoji={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Change emoji' })).toBeInTheDocument();
  });

  it('renders the emoji before More actions, matching the required [emoji] [More actions] order', () => {
    render(<PageTitleSection title="Untitled" emoji="📌" onSelectEmoji={vi.fn()} onEditDescription={vi.fn()} />);

    const controls = document.querySelector('.page-header-controls');
    const buttons = controls!.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute('aria-label', 'Change emoji');
    expect(buttons[1]).toHaveAttribute('aria-label', 'More actions');
  });

  it('renders the controls above the title, not beside it', () => {
    render(<PageTitleSection title="Untitled" />);

    const header = document.querySelector('.page-title-section')!;
    const controls = header.querySelector('.page-header-controls')!;
    const content = header.querySelector('.page-title-section__content')!;

    // .page-header-controls must precede .page-title-section__content
    // among header's children — DOM order is what puts it visually above
    // the title, since both are block-level children of the same flex
    // column (Page.TitleSection.css's `.page-title-section`).
    const position = controls.compareDocumentPosition(content);
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves the existing title/actions row untouched', () => {
    render(
      <PageTitleSection
        title="Untitled"
        emoji="📌"
        actions={<button aria-label="Configure">Configure</button>}
      />
    );

    expect(screen.getByRole('button', { name: 'Configure' })).toBeInTheDocument();
    expect(screen.getByText('Untitled')).toBeInTheDocument();
  });
});

describe('PageTitleSection — the content block', () => {
  it('renders just the title row and the description in the content block', () => {
    render(<PageTitleSection title="Untitled" description={<span>A description</span>} />);

    const content = document.querySelector('.page-title-section__content')!;
    // Just the title row and description — no third child.
    expect(content.children).toHaveLength(2);
  });
});

describe('PageTitleSection — the controls wrapper stays mounted', () => {
  it('renders the wrapper with no children when there is no emoji, no icon and no More actions menu', () => {
    render(<PageTitleSection title="Tasks" showMoreActions={false} />);

    const controls = document.querySelector('.page-header-controls')!;
    expect(controls).toBeInTheDocument();
    expect(controls.children).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('does not render the More actions button when the menu has nothing to offer, but keeps the wrapper', () => {
    // No emoji handler, cover handler, description handler or properties: nothing for the menu to list.
    render(<PageTitleSection title="Untitled" />);

    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    expect(document.querySelector('.page-header-controls')).toBeInTheDocument();
    expect(document.querySelector('.page-header-controls')!.children).toHaveLength(0);
  });

  it('renders the More actions button inside the same wrapper when there is something to offer', () => {
    render(<PageTitleSection title="Untitled" onEditDescription={vi.fn()} />);

    const controls = document.querySelector('.page-header-controls')!;
    const more = screen.getByRole('button', { name: 'More actions' });
    expect(controls.querySelector('.page-header-controls__menu')).toBe(more);
    expect(more.tabIndex).toBe(0);
    more.focus();
    expect(document.activeElement).toBe(more);
  });
});

describe('PageTitleSection — tabs slot', () => {
  it('offsets only collection header ghost tabs by their existing inline padding', () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const collectionCss = readFileSync(join(dir, '../body/CollectionBody.css'), 'utf8');
    const tabsCss = readFileSync(join(dir, '../../../../components/tabs/Tabs.css'), 'utf8');
    expect(tabsCss).toMatch(/\.tabs--ghost\s*\{[^}]*--tab-inline-padding:\s*var\(--space-6\);/);
    expect(tabsCss).toMatch(/\.tabs--ghost \.tab\s*\{[^}]*padding-inline:\s*var\(--tab-inline-padding\);/);
    expect(tabsCss).toMatch(/\.tabs--flat \.tab\s*\{[^}]*padding-inline:\s*var\(--space-12\);/);
    expect(collectionCss).toContain(".page__header:has(+ .page__body .collection__content) .page-title-section__tabs-row > .tabs--ghost {\n  margin-inline-start: calc(-1 * var(--tab-inline-padding));\n}");
  });

  it('renders nothing extra, and keeps the actions beside the title, when tabs is omitted', () => {
    render(<PageTitleSection title="Untitled" actions={<button>View</button>} />);

    expect(document.querySelector('.page-title-section__tabs-row')).toBeNull();
    expect(document.querySelector('.page-title-section__row .page-title-section__actions')).toBeInTheDocument();
  });

  it('renders the tabs in their own row after the title block', () => {
    render(<PageTitleSection title="Untitled" tabs={<div data-testid="tabs">tabs</div>} />);

    const content = document.querySelector('.page-title-section__content')!;
    const row = document.querySelector('.page-title-section__tabs-row')!;
    expect(content.nextElementSibling).toBe(row);
    // The tabs are the row's direct child — there is no wrapper element around them.
    expect(screen.getByTestId('tabs').parentElement).toBe(row);
  });

  it('moves the title actions onto the tabs row while tabs are set', () => {
    render(<PageTitleSection title="Untitled" tabs={<div>tabs</div>} actions={<button>View</button>} />);

    expect(document.querySelector('.page-title-section__row .page-title-section__actions')).toBeNull();
    expect(
      document.querySelector('.page-title-section__tabs-row > .page-title-section__actions')
    ).toContainElement(screen.getByRole('button', { name: 'View' }));
  });
});

describe('PageTitleSection — the three page-header-controls configurations', () => {
  it('user-owned (e.g. a Note/Folder/Tag): shows the emoji when set, and always mounts More actions', () => {
    render(<PageTitleSection title="My Note" emoji="🍄" onSelectEmoji={vi.fn()} onEditDescription={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Change emoji' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change emoji' })?.textContent).toContain('🍄');
  });

  it('system-reserved (e.g. Assets/Archive/Favorites): shows the fixed icon, never an emoji control, never More actions', () => {
    render(<PageTitleSection title="Assets" icon="layers" showMoreActions={false} />);

    expect(document.querySelector('.page-header-controls__icon')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change emoji' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  });

  it('Daily Notes: shows neither emoji nor icon, but still mounts More actions', () => {
    render(<PageTitleSection title="September 25, 2026" onEditDescription={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'Change emoji' })).not.toBeInTheDocument();
    expect(document.querySelector('.page-header-controls__icon')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More actions' })).toBeInTheDocument();
  });

  it('never leaves an empty placeholder for a missing emoji/icon', () => {
    render(<PageTitleSection title="September 25, 2026" onEditDescription={vi.fn()} />);

    const controls = document.querySelector('.page-header-controls')!;
    expect(controls.querySelector('.page-header-controls__emoji')).not.toBeInTheDocument();
    expect(controls.querySelector('.page-header-controls__icon')).not.toBeInTheDocument();
    // Only the always-mounted More actions button remains.
    expect(controls.children).toHaveLength(1);
  });
});

describe('PageTitleSection — the visible emoji is its own entry point', () => {
  it('clicking an already-set emoji opens the emoji picker directly, without opening More actions', () => {
    render(<PageTitleSection title="My Note" emoji="🍄" onSelectEmoji={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Change emoji' }));

    expect(screen.getByPlaceholderText('Search emoji')).toBeInTheDocument();
    // More actions' own root content never opened alongside it.
    expect(screen.queryByText('More actions')).not.toBeInTheDocument();
  });

  it('selecting a new emoji from that picker persists it and closes the picker', () => {
    const onSelectEmoji = vi.fn();
    render(<PageTitleSection title="My Note" emoji="🍄" onSelectEmoji={onSelectEmoji} />);

    fireEvent.click(screen.getByRole('button', { name: 'Change emoji' }));
    const firstEmoji = document.querySelector<HTMLButtonElement>('.emoji-tray__item')!;
    fireEvent.click(firstEmoji);

    expect(onSelectEmoji).toHaveBeenCalledTimes(1);
    expect(screen.queryByPlaceholderText('Search emoji')).not.toBeInTheDocument();
  });

  it('an already-set emoji still offers Cover image/Description in More actions, but never Emoji', () => {
    render(
      <PageTitleSection
        title="My Note"
        emoji="🍄"
        onSelectEmoji={vi.fn()}
        onSetCoverImage={vi.fn()}
        onEditDescription={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

    expect(screen.getByText('Cover image')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.queryByText('Change icon')).not.toBeInTheDocument();
  });
});

describe('PageTitleSection — there is no cover-image control in the header itself', () => {
  it('never renders a cover button/thumbnail in the header, regardless of hasCoverImage', () => {
    const { rerender } = render(
      <PageTitleSection title="My Note" onSetCoverImage={vi.fn()} hasCoverImage={false} />
    );
    expect(screen.queryByRole('button', { name: 'Change cover image' })).not.toBeInTheDocument();
    expect(document.querySelector('.page-header-controls__cover')).not.toBeInTheDocument();

    rerender(
      <PageTitleSection title="My Note" onSetCoverImage={vi.fn()} hasCoverImage={true} />
    );
    expect(screen.queryByRole('button', { name: 'Change cover image' })).not.toBeInTheDocument();
    expect(document.querySelector('.page-header-controls__cover')).not.toBeInTheDocument();
  });

  it('keeps the controls to [emoji] [More actions] even when a cover is set', () => {
    render(
      <PageTitleSection title="My Note" emoji="🍄" onSelectEmoji={vi.fn()} onSetCoverImage={vi.fn()} onEditDescription={vi.fn()} hasCoverImage />
    );

    const controls = document.querySelector('.page-header-controls')!;
    const buttons = controls.querySelectorAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute('aria-label', 'Change emoji');
    expect(buttons[1]).toHaveAttribute('aria-label', 'More actions');
  });

  it('hides "Cover image" from More actions once hasCoverImage is true, using the existing cover state — no header trigger takes its place', () => {
    render(
      <PageTitleSection
        title="My Note"
        onSelectEmoji={vi.fn()}
        onSetCoverImage={vi.fn()}
        onEditDescription={vi.fn()}
        hasCoverImage
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

    expect(screen.getByText('Change icon')).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.queryByText('Cover image')).not.toBeInTheDocument();
  });

  it('when no cover is set, More actions still offers Cover image', () => {
    render(<PageTitleSection title="My Note" onSetCoverImage={vi.fn()} hasCoverImage={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

    expect(screen.getByText('Cover image')).toBeInTheDocument();
  });
});

describe('PageTitleSection — an emoji nothing can change (an archived page)', () => {
  it('is shown, but is not a button: no Change emoji control and no picker', () => {
    const { container } = render(<PageTitleSection title="Old" emoji="🍄" />);

    expect(screen.queryByRole('button', { name: 'Change emoji' })).not.toBeInTheDocument();
    expect(container.querySelector('.page-header-controls__emoji--static')?.textContent).toContain('🍄');
    expect(container.querySelector('button.page-header-controls__emoji')).toBeNull();
  });
});

describe('PageTitleSection — headerControls (the row above the title)', () => {
  it('renders them at the end of the controls row, above the title block', () => {
    render(<PageTitleSection title="Untitled" headerControls={<button>extra</button>} />);

    const row = document.querySelector('.page-title-section > .page-header-controls')!;
    const extra = screen.getByRole('button', { name: 'extra' });
    expect(row.contains(extra)).toBe(true);
    expect(row.lastElementChild).toBe(extra.closest('.page-header-controls__extra'));
    expect(row.nextElementSibling).toBe(document.querySelector('.page-title-section__content'));
  });

  it('renders no wrapper at all when there are none', () => {
    render(<PageTitleSection title="Untitled" />);
    expect(document.querySelector('.page-header-controls__extra')).toBeNull();
  });

  it('keeps the other controls alongside it', () => {
    render(
      <PageTitleSection
        title="Untitled"
        emoji="📝"
        onSelectEmoji={() => {}}
        headerControls={<button>extra</button>}
      />
    );
    expect(screen.getByRole('button', { name: 'Change emoji' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'extra' })).toBeInTheDocument();
  });
});

