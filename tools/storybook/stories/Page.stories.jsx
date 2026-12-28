import React from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Page } from '../../../packages/ui/src/components/page/Page.jsx';
import { PageBanner } from '../../../packages/ui/src/components/page/PageBanner.jsx';
import { PageTopBar } from '../../../packages/ui/src/components/page/PageTopBar.jsx';
import { PageBreadcrumb } from '../../../packages/ui/src/components/page/PageBreadcrumb.jsx';
import { PageTitleSection } from '../../../packages/ui/src/components/page/PageTitleSection.jsx';
import { PageDivider } from '../../../packages/ui/src/components/page/PageDivider.jsx';
import { PageDescription } from '../../../packages/ui/src/components/page/PageDescription';
import { PageCover } from '../../../packages/ui/src/features/page/PageCover.jsx';
import { ButtonGroup, ButtonGroupDivider } from '../../../packages/ui/src/components/button/ButtonGroup.jsx';
import { CollectionHeaderActions } from '../../../packages/ui/src/features/collection/CollectionHeaderActions.jsx';
import { ViewPane } from '../../../packages/ui/src/features/collection/ViewPane.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { sampleWide } from '../sampleMedia.mjs';
import { Case } from '../storyHelpers.jsx';

export default { title: 'Components/Page', component: Page, parameters: { layout: 'fullscreen' } };

const crumbs = [
  { id: 'home', title: 'Home', icon: 'folder' },
  { id: 'recipes', title: 'Recipes', emoji: '🍅' },
  { id: 'pasta', title: 'Weeknight pasta', icon: 'note' },
];

const Viewport = ({ children }) => <div style={{ height: 420, display: 'grid' }}>{children}</div>;
const body = (
  <div style={{ padding: '0 var(--space-40) var(--space-24)', color: 'var(--foreground-primary)' }}>
    {Array.from({ length: 3 }, (_, i) => <p key={i}>Body paragraph {i + 1}. The page body is supplied by its caller.</p>)}
  </div>
);

export const Basic = {
  render: () => (
    <Viewport>
      <Page topBar={<PageTopBar leading={<PageBreadcrumb items={crumbs} />} trailing={<Button isIconOnly size="medium" aria-label="More"><AppIcon icon="moreHorizontal" /></Button>} />}>
        <PageTitleSection title="Weeknight pasta" controls={<Button size="small" leading={<AppIcon icon="smile" />}>Add icon</Button>} />
        {body}
      </Page>
    </Viewport>
  ),
};

export const DailyNotePlainHeading = {
  render: () => <Viewport><Page><PageTitleSection title="Today, 28 December">{body}</PageTitleSection></Page></Viewport>,
  play: async ({ canvasElement }) => {
    const heading = within(canvasElement).getByRole('heading', { name: 'Today, 28 December' });
    expect(heading.closest('.ProseMirror, [contenteditable]')).toBeNull();
  },
};

const periodModel = { frozen: false, selectPane() {} };
const periodStory = (viewId, unit, reset, icon) => ({
  render: () => <Viewport><Page scrollable={false}><ViewPane model={periodModel} tabId="preview" paneId="period"
    viewId={viewId} active visible /></Page></Viewport>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = () => canvas.getByRole('heading', { level: 1 }).textContent;
    const current = heading();
    const body = canvasElement.querySelector('.collection-body').innerHTML;
    const controls = canvas.getByRole('group', { name: unit === 'week' ? 'Week navigation' : 'Day navigation' });
    const previous = canvas.getByRole('button', { name: `Previous ${unit}` });
    const currentButton = canvas.getByRole('button', { name: reset });
    const next = canvas.getByRole('button', { name: `Next ${unit}` });
    expect(controls.querySelectorAll('.button-group--raised')).toHaveLength(2);
    expect(previous.parentElement).toHaveClass('button-group--raised');
    expect(next.parentElement).toHaveClass('button-group--raised');
    expect(previous.parentElement).not.toBe(next.parentElement);
    expect(currentButton.parentElement).toBe(controls);
    expect(currentButton).toHaveClass('button--ghost');
    expect(currentButton.querySelector(`[data-icon="${icon}"]`)).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: `Previous ${unit}` }));
    expect(heading()).not.toBe(current);
    await userEvent.click(canvas.getByRole('button', { name: reset }));
    await waitFor(() => expect(heading()).toBe(current));
    await userEvent.click(canvas.getByRole('button', { name: `Next ${unit}` }));
    expect(heading()).not.toBe(current);
    expect(canvasElement.querySelector('.collection-body').innerHTML).toBe(body);
  },
});
export const TaskDayNavigation = periodStory('task-today', 'day', 'Go to today', 'calendarToday');
export const TaskWeekNavigation = periodStory('task-week', 'week', 'Go to this week', 'calendarDots');

export const WithBanners = {
  render: () => (
    <div style={{ display: 'grid', gap: 12 }}>
      {['full-width', 'inset'].flatMap((layout) => ['neutral', 'danger'].map((variant) => (
        <Case key={layout + variant} name={`layout="${layout}" variant="${variant}"`}>
          <div style={{ width: 640 }}>
            <PageBanner layout={layout} variant={variant} message={variant === 'danger' ? 'This note is in Trash' : 'This note is read-only'}
              actions={<Button size="small" variant={variant === 'danger' ? 'outline' : 'ghost'}>Restore</Button>} />
          </div>
        </Case>
      )))}
      <Case name="no actions"><div style={{ width: 640 }}><PageBanner message="Syncing…" /></div></Case>
    </div>
  ),
};

export const WithCovers = {
  render: () => (
    <Viewport>
      <Page coverPlacement="above"
        topBar={<PageTopBar leading={<PageBreadcrumb items={crumbs.slice(0, 1)} />} />}
        banner={<PageBanner message="Read-only" actions={<Button size="small">Edit</Button>} />}
        topCover={<div style={{ height: 96, backgroundImage: `url(${sampleWide})`, backgroundSize: 'cover' }} />}>
        <PageTitleSection title="Cover above" />
        {body}
      </Page>
    </Viewport>
  ),
};

export const SideCover = {
  render: () => (
    <Viewport>
      <Page coverPlacement="side" topBar={<PageTopBar leading={<PageBreadcrumb items={crumbs.slice(0, 1)} />} />}
        sideCover={<aside style={{ width: 96, backgroundImage: `url(${sampleWide})`, backgroundSize: 'cover' }} aria-hidden="true" />}>
        <PageTitleSection title="Cover beside" />
        {body}
      </Page>
    </Viewport>
  ),
};

export const NotScrollable = {
  render: () => (
    <Viewport>
      <Page scrollable={false} topBar={<PageTopBar leading={<PageBreadcrumb items={crumbs.slice(0, 1)} />} />}>
        <PageTitleSection title="Children own scrolling" />
      </Page>
    </Viewport>
  ),
};

function RoundedDocumentExample() {
  const trigger = React.useRef(null);
  return <Viewport>
    <Page scrollable={false} coverPlacement="side"
      topBar={<PageTopBar leading={<PageBreadcrumb items={crumbs.slice(0, 1)} />} />}
      sideCover={<PageCover image={{ src: sampleWide }} resource={{ kind: 'note', id: 'clip-example' }}
        placement="side" position={50} triggerRef={trigger} handlers={{}}
        onSavePosition={() => {}} onLoadFailureChange={() => {}} />}>
      <section data-testid="opaque-scroll-content" tabIndex={0} aria-label="Page content"
        style={{ background: 'var(--surface-primary)', flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div style={{ minHeight: 800 }}><PageTitleSection title="Rounded document" />{body}</div>
      </section>
    </Page>
  </Viewport>;
}
export const RoundedDocumentClipsOpaqueChildren = {
  render: () => <RoundedDocumentExample />,
  play: async ({ canvasElement }) => {
    const documentSurface = canvasElement.querySelector('.page__document');
    expect(getComputedStyle(documentSurface).overflow).toBe('clip');
    const content = within(canvasElement).getByTestId('opaque-scroll-content');
    expect(getComputedStyle(content).overflowY).toBe('auto');
  },
};

export const TopBarParts = {
  render: () => (
    <div style={{ display: 'grid', gap: 12, width: 640 }}>
      <Case name="empty top bar (history is in the sidebar)"><PageTopBar /></Case>
      <Case name="leading + menu + trailing"><PageTopBar leading={<PageBreadcrumb items={crumbs.slice(0, 1)} />} menu={<Button size="small">Menu</Button>} trailing={<Button size="small">Share</Button>} /></Case>
    </div>
  ),
};

export const Breadcrumbs = {
  render: () => (
    <div style={{ display: 'grid', gap: 16, minHeight: 220 }}>
      <Case name="single item (hidden: no parent)"><PageBreadcrumb items={crumbs.slice(0, 1)} /></Case>
      <Case name="path (menu trigger)"><PageBreadcrumb items={crumbs} /></Case>
      <Case name="path (inline)"><PageBreadcrumb items={crumbs} variant="path" /></Case>
      <Case name="path (inline, deep — collapsed to …)"><PageBreadcrumb items={[
        { id: 'folder:work', title: 'Work', icon: 'folder', onClick: () => {} },
        { id: 'folder:projects', title: 'Projects', icon: 'folder', onClick: () => {} },
        ...crumbs,
      ]} variant="path" /></Case>
      <Case name="path (inline, a task under its note)"><PageBreadcrumb items={[
        { id: 'view:unsorted', title: 'Inbox', icon: 'tray', onClick: () => {} },
        { id: 'note', title: 'Weeknight pasta', icon: 'note', onClick: () => {} },
        { id: 'task', title: 'Buy tomatoes', icon: 'note' },
      ]} variant="path" /></Case>
      <Case name="no icon (no space reserved)"><PageBreadcrumb items={[{ id: 'plain-parent', title: 'Parent', onClick: () => {} }, { id: 'plain-note', title: 'Note' }]} /></Case>
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const crumb of canvasElement.querySelectorAll('.page-breadcrumb')) {
      const style = getComputedStyle(crumb);
      expect(style.height).toBe('28px');
      expect(style.paddingInlineStart).toBe('6px');
      expect(style.paddingInlineEnd).toBe('6px');
      expect(style.borderRadius).toBe('10px');
    }
  },
};

export const BreadcrumbMenu = {
  render: () => <div style={{ minHeight: 220 }}><PageBreadcrumb items={crumbs} /></div>,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: /Weeknight pasta/ });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: 'Page location' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getAllByRole('menuitem').length).toBe(crumbs.length);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(trigger).toHaveFocus();
  },
};

export const BreadcrumbHiddenPath = {
  render: () => <div style={{ minHeight: 220 }}><PageBreadcrumb variant="path" items={[{ id: 'work', title: 'Work', icon: 'folder' }, ...crumbs]} /></div>,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'Show hidden path segments' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: 'Hidden path segments' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Home']);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(trigger).toHaveFocus();
  },
};

export const Descriptions = {
  render: () => (
    <div style={{ display: 'grid', gap: 12, width: 440 }}>
      <Case name="static text"><PageDescription>A short description of this page.</PageDescription></Case>
      <Case name="editable"><PageDescription editable onCommit={() => {}}>Editable description</PageDescription></Case>
      <Case name="editable, empty (placeholder)"><PageDescription editable onCommit={() => {}}>{''}</PageDescription></Case>
      <Case name="disabled"><PageDescription editable isDisabled onCommit={() => {}}>Cannot be edited</PageDescription></Case>
    </div>
  ),
};

export const DescriptionEditing = {
  render: () => <div style={{ width: 440 }}><PageDescription editable onCommit={() => {}}>First</PageDescription></div>,
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByLabelText('Description');
    await userEvent.click(field);
    await userEvent.keyboard('{End} second{Enter}');
    expect(field).toHaveTextContent('First second');
  },
};

export const Dividers = {
  render: () => (
    <Viewport>
      <Page>
        {['solid', 'wavy', 'dotted'].map((variant) => (
          <div key={variant} style={{ padding: '0 var(--space-40)', color: 'var(--foreground-primary)' }}>
            <p>{variant}</p>
            <PageDivider variant={variant} style={{ margin: 0 }} />
          </div>
        ))}
      </Page>
    </Viewport>
  ),
  play: async ({ canvasElement }) => {
    const rules = within(canvasElement).getAllByRole('separator');
    await expect(rules.map((rule) => rule.dataset.variant)).toEqual(['solid', 'wavy', 'dotted']);
  },
};

const createActions = (
  <>
    <ButtonGroup aria-label="Preferences">
      <Button isIconOnly size="medium" aria-label="View options"><AppIcon icon="settings" /></Button>
    </ButtonGroup>
    <ButtonGroup aria-label="Create">
      <Button isIconOnly size="medium" aria-label="New"><AppIcon icon="plus" /></Button>
      <ButtonGroupDivider />
      <Button isIconOnly size="medium" aria-label="Add options" aria-haspopup="menu" style={{ width: 'var(--space-16)' }}>
        <AppIcon icon="caretDown" size={12} />
      </Button>
    </ButtonGroup>
  </>
);

export const TitleActions = {
  render: () => (
    <div style={{ display: 'grid', gap: 16 }}>
      <Case name="Title and actions (any content fits the slot)">
        <Viewport><Page><PageTitleSection title="Fruit" actions={createActions} />{body}</Page></Viewport>
      </Case>
      <Case name="Long title wraps; actions keep their size and stay on the first line">
        <Viewport><Page><PageTitleSection title="A very long collection name that has to wrap onto a second line to prove the actions stay put" actions={createActions} />{body}</Page></Viewport>
      </Case>
      <Case name="With a description">
        <Viewport><Page><PageTitleSection title="Fruit" description={<PageDescription>All the fruit notes.</PageDescription>} actions={createActions} />{body}</Page></Viewport>
      </Case>
      <Case name="No actions (nothing reserved)">
        <Viewport><Page><PageTitleSection title="Fruit" />{body}</Page></Viewport>
      </Case>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const slots = canvasElement.querySelectorAll('.page-title-section__actions');
    await expect(slots).toHaveLength(3);
    const title = canvasElement.querySelector('.page-title-section__title').getBoundingClientRect();
    const slot = slots[0].getBoundingClientRect();
    // Right of the title, and one title line tall (40px) with its content centered.
    await expect(slot.left).toBeGreaterThanOrEqual(title.right - 1);
    await expect(slot.height).toBeGreaterThanOrEqual(40);
  },
};

export const CollectionActions = {
  render: () => (
    <Viewport>
      <Page>
        <PageTitleSection title="Fruit" actions={
          <CollectionHeaderActions
            preferences={{ view: { sort: { key: 'name', descending: false } }, onSortChange: () => {} }}
            create={{ onAdd: () => {}, onAddFolder: () => {} }} />
        } />
        {body}
      </Page>
    </Viewport>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add options' }));
    const menu = within(document.body);
    await expect(await menu.findByRole('menuitem', { name: 'New folder' })).not.toHaveAttribute('aria-disabled');
    await expect(menu.getByRole('menuitem', { name: 'From template' })).toHaveAttribute('aria-disabled', 'true');
  },
};
