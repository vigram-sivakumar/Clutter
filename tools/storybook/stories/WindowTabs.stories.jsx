import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { WindowTab, WindowTabs } from '../../../packages/ui/src/components/window-tabs/WindowTabs.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { IdentityImageContext } from '../../../packages/ui/src/components/icon/IdentityImageContext.ts';
import { WindowTabsMenu } from '../../../packages/ui/src/components/window-tabs/WindowTabsMenu.jsx';
import { Case } from '../storyHelpers.jsx';
import { Page } from '../../../packages/ui/src/components/page/Page.jsx';
import { PageTopBar } from '../../../packages/ui/src/components/page/PageTopBar.jsx';
import { PageBreadcrumb } from '../../../packages/ui/src/components/page/PageBreadcrumb.jsx';
import { Sidebar } from '../../../packages/ui/src/features/sidebar/Sidebar.jsx';
import { SidebarToggle } from '../../../packages/ui/src/features/sidebar/SidebarToggle.jsx';

// A mock identity image (a note's cover image used as its icon): the resolver hands the shared icon a source to draw.
const MOCK_IMAGE = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#f6a04d'/><stop offset='1' stop-color='#d6336c'/></linearGradient></defs><rect width='40' height='40' fill='url(#g)'/><circle cx='20' cy='22' r='9' fill='#fff' fill-opacity='.85'/></svg>")}`;

export default { title: 'Components/WindowTabs', component: WindowTabs };

const INITIAL = [
  { id: 'new', title: 'New Note', icon: 'note' },
  { id: 'apple', title: 'Apple pie recipes', icon: 'note', emoji: '🍎' },
  { id: 'templates', title: 'Templates', icon: 'template' },
];

const MANY = Array.from({ length: 9 }, (_, index) => ({ id: `tab-${index}`, title: ['Apple pie recipes', 'Shopping list', 'Trip to Lisbon', 'Garden plan', 'Meeting notes', 'Reading list', 'Budget', 'Ideas', 'Templates'][index], icon: 'note' }));

const RECENTLY_CLOSED = [
  { id: 'closed-1', title: 'Weekend itinerary', icon: 'note' },
  { id: 'closed-2', title: 'Pasta night', icon: 'note', emoji: '🍝' },
  { id: 'closed-3', title: 'Budget 2027', icon: 'note' },
  { id: 'closed-4', title: 'Reading list', icon: 'note', emoji: '📚' },
  { id: 'closed-5', title: 'Garden plan', icon: 'note', emoji: '🌱' },
];

const WITH_IMAGE = [
  { id: 'trip', title: 'Trip to Lisbon', icon: 'note', image: 'mock-image' },
  { id: 'garden', title: 'Garden plan', icon: 'note', image: 'mock-image' },
  INITIAL[0],
];

function Example({ initial = INITIAL, initialClosed = [], variant = 'default', dismissPlacement = 'trailing', width = 520 }) {
  const [tabs, setTabs] = useState(initial);
  const [value, setValue] = useState(initial[0]?.id);
  // The five most recently closed tabs, newest first, as the window keeps them.
  const [closed, setClosed] = useState(initialClosed);
  const close = id => {
    const next = tabs.filter(tab => tab.id !== id);
    setClosed(current => [tabs.find(tab => tab.id === id), ...current].slice(0, 5));
    setTabs(next);
    if (value === id) setValue(next[0]?.id);
  };
  const reopen = index => {
    const tab = closed[index];
    setClosed(current => current.filter((_, at) => at !== index));
    setTabs(current => [...current, tab]);
    setValue(tab.id);
  };
  const closeButton = tab => <Button size="xs" isIconOnly aria-label={`Close ${tab.title}`} onClick={() => close(tab.id)}><AppIcon icon="dismiss" /></Button>;
  const strip = (
    <WindowTabs
      variant={variant}
      dismissPlacement={dismissPlacement}
      value={value}
      onValueChange={setValue}
      aria-label="Open tabs"
      actions={<Button variant="ghost" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button>}
      overflowAction={<WindowTabsMenu tabs={tabs.map(tab => ({ ...tab, noteId: tab.id, iconImage: tab.image }))} onSelect={setValue} closedTabs={closed.map(tab => ({ ...tab, noteId: tab.id, iconImage: tab.image }))} onReopen={reopen} onClose={close} />}
    >
      {tabs.map(tab => (
        <WindowTab
          key={tab.id}
          value={tab.id}
          leading={tab.icon || tab.emoji || tab.image ? <AppIcon icon={tab.icon} noteId={tab.id} emoji={tab.emoji} iconImage={tab.image} /> : null}
          actions={closeButton(tab)}
        >
          {tab.title}
        </WindowTab>
      ))}
    </WindowTabs>
  );
  return (
    <IdentityImageContext.Provider value={() => MOCK_IMAGE}>
    <div style={{ width }}>
      {variant === 'attached' ? (
        <div style={{ background: 'var(--surface-secondary)', padding: 8, borderRadius: 'var(--radius-md)' }}>
          <div style={{ position: 'relative', zIndex: 3 }}>{strip}</div>
          <div style={{ height: 64, background: 'var(--surface-primary)', borderRadius: 'var(--radius-lg)', borderTopLeftRadius: tabs[0]?.id === value ? 0 : undefined, boxShadow: 'var(--ring-inner), var(--ring-outer), var(--shadow-doc)' }} />
        </div>
      ) : strip}
    </div>
    </IdentityImageContext.Provider>
  );
}

const SPLIT_PANES = [
  { id: 'left', title: 'Apple pie recipes', emoji: '🍎' },
  { id: 'right', title: 'Shopping list' },
  { id: 'third', title: 'Trip to Lisbon' },
  { id: 'fourth', title: 'Garden plan', emoji: '🌱' },
];

function SplitExample({ paneCount = 2, dismissPlacement = 'trailing' }) {
  const [value, setValue] = useState('split');
  const [panes, setPanes] = useState(SPLIT_PANES.slice(0, paneCount));
  const [pane, setPane] = useState('left');
  const closePane = id => {
    const next = panes.filter(item => item.id !== id);
    setPanes(next);
    if (pane === id) setPane(next[0]?.id);
  };
  const draw = item => <AppIcon icon="note" noteId={item.id} emoji={item.emoji} />;
  const closeButton = item => <Button size="xs" isIconOnly aria-label={`Close ${item.title}`} onClick={() => closePane(item.id)}><AppIcon icon="dismiss" /></Button>;
  const only = panes.length === 1 ? panes[0] : null;
  return (
    <div style={{ width: 520 }}>
      <WindowTabs value={value} onValueChange={setValue} dismissPlacement={dismissPlacement} aria-label="Open tabs with a split">
        <WindowTab value="note" leading={<AppIcon icon="note" noteId="note" />}>New Note</WindowTab>
        {/* Closing a pane leaves the tab; closing the last but one turns it back into an ordinary tab. */}
        {panes.length > 1 ? (
          <WindowTab
            value="split"
            panes={panes.map(item => ({ id: item.id, leading: draw(item), title: item.title, actions: closeButton(item) }))}
            activePane={pane}
            onPaneSelect={setPane}
          />
        ) : only && (
          <WindowTab value="split" leading={draw(only)} actions={closeButton(only)}>{only.title}</WindowTab>
        )}
      </WindowTabs>
    </div>
  );
}

export const Variants = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      <Case name="Default (dismiss in trailing slot)"><Example initialClosed={RECENTLY_CLOSED} /></Case>
      <Case name="Default (dismiss in leading slot on hover)"><Example dismissPlacement="leading" /></Case>
      <Case name="Attached to page (variant=&quot;attached&quot;)"><Example variant="attached" /></Case>
      <Case name="Image instead of an icon or emoji"><Example initial={WITH_IMAGE} /></Case>
      <Case name="Long title, one tab"><Example initial={[{ id: 'long', title: 'A very long note title that must be cut short', icon: 'note' }]} /></Case>
      <Case name="Split tab (two panes, each closes on its own; dismiss in trailing slot)"><SplitExample paneCount={2} /></Case>
      <Case name="Split tab (two panes, dismiss in leading slot as in the app)"><SplitExample paneCount={2} dismissPlacement="leading" /></Case>
      <Case name="Split tab (three panes: inactive panes are icon-only and always show dismiss on hover)"><SplitExample paneCount={3} /></Case>
      <Case name="Overflowing strip (faded gradient, plus &amp; tabs buttons always visible)"><Example initial={MANY} initialClosed={RECENTLY_CLOSED} /></Case>
    </div>
  ),
};

export const SelectAndClose = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [first, second] = canvas.getAllByRole('tab');
    expect(first).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(second);
    expect(second).toHaveAttribute('aria-selected', 'true');
    // Keyboard: Tab reaches each tab, Enter selects it.
    first.focus();
    await userEvent.keyboard('{Enter}');
    expect(first).toHaveAttribute('aria-selected', 'true');
    // Closing never selects the tab it sits in.
    await userEvent.click(canvas.getByRole('button', { name: 'Close Templates' }));
    expect(canvas.getAllByRole('tab')).toHaveLength(2);
  },
};

function HeaderGeometryExample() {
  const [revealed, setRevealed] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [selected, setSelected] = useState('apple');
  return (
    <div style={{ width: 720 }}>
      <label><input type="checkbox" checked={revealed} onChange={event => setRevealed(event.target.checked)} />Show window tabs</label>
      <div className="window-shell native-window-shell" style={{ height: 260, marginTop: 12, overflow: 'clip' }}>
        <div className="workspace" data-sidebar-collapsed={!sidebarVisible}>
          <SidebarToggle visible={sidebarVisible} sidebarId="geometry-sidebar" onToggle={() => setSidebarVisible(value => !value)} />
          <div className="workspace__sidebar-slot" id="geometry-sidebar" inert={sidebarVisible ? undefined : ''}>
            <Sidebar controls={<>
              <Button size="medium" isIconOnly aria-label="Search"><AppIcon icon="magnifyingGlass" /></Button>
              <Button size="medium" isIconOnly aria-label="Create"><AppIcon icon="plus" /></Button>
            </>} />
          </div>
          <main className="page-area" data-tabs-revealed={revealed ? '' : undefined}>
            <div className="window-tabs-bar">
              <WindowTabs value={selected} onValueChange={setSelected} aria-label="Header geometry tabs"
                actions={<Button size="medium" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button>}>
                {/* The final remaining tab has no close action, as in WorkspaceTabs. */}
                <WindowTab value="apple" leading={<AppIcon icon="note" />}>Apple pie</WindowTab>
              </WindowTabs>
            </div>
            <Page scrollable={false} topBar={<PageTopBar leading={<PageBreadcrumb variant="path" items={[
              { id: 'folder:recipes', title: 'Recipes', icon: 'folder', onClick: () => {} },
              { id: 'apple', title: 'Apple pie', icon: 'note' },
            ]} />} />} />
          </main>
        </div>
      </div>
    </div>
  );
}

export const HeaderGeometry = {
  render: () => <HeaderGeometryExample />,
};

export const CloseOneHalf = {
  name: 'Close one half of a split tab',
  render: () => <SplitExample paneCount={2} dismissPlacement="leading" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getAllByRole('tab')).toHaveLength(3);
    // Each half closes itself: the other stays, as an ordinary selected tab.
    await userEvent.click(canvas.getByRole('button', { name: 'Close Apple pie recipes' }));
    expect(canvas.getAllByRole('tab')).toHaveLength(2);
    expect(canvas.getByRole('tab', { name: /Shopping list/ })).toHaveAttribute('aria-selected', 'true');
  },
};
