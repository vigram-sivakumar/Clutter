import React, { useState, useRef } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { WindowTab, WindowTabs } from '../../../packages/ui/src/components/window-tabs/WindowTabs.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { IdentityImageContext } from '../../../packages/ui/src/components/icon/IdentityImageContext.ts';
import { Case } from '../storyHelpers.jsx';
import { Page } from '../../../packages/ui/src/components/page/Page.jsx';
import { PageTopBar } from '../../../packages/ui/src/components/page/PageTopBar.jsx';
import { PageBreadcrumb } from '../../../packages/ui/src/components/page/PageBreadcrumb.jsx';
import { Sidebar } from '../../../packages/ui/src/features/sidebar/Sidebar.jsx';
import { SidebarHistory } from '../../../packages/ui/src/features/sidebar/SidebarHistory.jsx';
import { SidebarCreateMenu } from '../../../packages/ui/src/features/sidebar/SidebarCreateMenu.jsx';
import { SidebarSpaceMenu } from '../../../packages/ui/src/features/sidebar/SidebarSpaceMenu.jsx';
import { SidebarToggle } from '../../../packages/ui/src/features/sidebar/SidebarToggle.jsx';

import { useSidebarReveal } from '../../../packages/ui/src/features/sidebar/useSidebarReveal';

// A mock identity image (a note's cover image used as its icon): the resolver hands the shared icon a source to draw.
const MOCK_IMAGE = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#f6a04d'/><stop offset='1' stop-color='#d6336c'/></linearGradient></defs><rect width='40' height='40' fill='url(#g)'/><circle cx='20' cy='22' r='9' fill='#fff' fill-opacity='.85'/></svg>")}`;

export default { title: 'Components/WindowTabs', component: WindowTabs };

const INITIAL = [
  { id: 'new', title: 'New Note', icon: 'note' },
  { id: 'apple', title: 'Apple pie recipes', icon: 'note', emoji: '🍎' },
  { id: 'templates', title: 'Templates', icon: 'template' },
];

const MANY = Array.from({ length: 9 }, (_, index) => ({
  id: `tab-${index}`,
  title: ['Apple pie recipes', 'Shopping list', 'Trip to Lisbon', 'Garden plan', 'Meeting notes', 'Reading list', 'Budget', 'Ideas', 'Templates'][index],
  icon: 'note',
}));

const WITH_IMAGE = [
  { id: 'trip', title: 'Trip to Lisbon', icon: 'note', image: 'mock-image' },
  { id: 'garden', title: 'Garden plan', icon: 'note', image: 'mock-image' },
  INITIAL[0],
];

function Example({ initial = INITIAL, leading, width = 520 }) {
  const [tabs, setTabs] = useState(initial);
  const [value, setValue] = useState(initial[0]?.id);
  const close = id => {
    const next = tabs.filter(tab => tab.id !== id);
    setTabs(next);
    if (value === id) setValue(next[0]?.id);
  };
  return (
    <IdentityImageContext.Provider value={() => MOCK_IMAGE}>
      <div style={{ width }}>
        <WindowTabs
          value={value}
          onValueChange={setValue}
          aria-label="Open tabs"
          leading={leading}
          trailing={<Button variant="ghost" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button>}
        >
          {tabs.map(tab => (
            <WindowTab
              key={tab.id}
              value={tab.id}
              leading={tab.icon || tab.emoji || tab.image ? <AppIcon icon={tab.icon} noteId={tab.id} emoji={tab.emoji} iconImage={tab.image} /> : null}
              onClose={() => close(tab.id)}
            >
              {tab.title}
            </WindowTab>
          ))}
        </WindowTabs>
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

function SplitExample({ paneCount = 2 }) {
  const [value, setValue] = useState('split');
  const [panes, setPanes] = useState(SPLIT_PANES.slice(0, paneCount));
  const [pane, setPane] = useState('left');
  const closePane = id => {
    const next = panes.filter(item => item.id !== id);
    setPanes(next);
    if (pane === id) setPane(next[0]?.id);
  };
  const draw = item => <AppIcon icon="note" noteId={item.id} emoji={item.emoji} />;
  const only = panes.length === 1 ? panes[0] : null;
  return (
    <div style={{ width: 520 }}>
      <WindowTabs
        value={value}
        onValueChange={setValue}
        aria-label="Open tabs with a split"
        trailing={<Button variant="ghost" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button>}
      >
        <WindowTab value="note" leading={<AppIcon icon="note" noteId="note" />}>New Note</WindowTab>
        {/* Closing a pane leaves the tab; closing the last but one turns it back into an ordinary tab. */}
        {panes.length > 1 ? (
          <WindowTab
            value="split"
            panes={panes.map(item => ({ id: item.id, leading: draw(item), title: item.title, onClose: () => closePane(item.id) }))}
            activePane={pane}
            onPaneSelect={id => { setValue('split'); setPane(id); }}
          />
        ) : only && (
          <WindowTab value="split" paneId={only.id} leading={draw(only)} onClose={() => closePane(only.id)}>{only.title}</WindowTab>
        )}
      </WindowTabs>
    </div>
  );
}

export const Variants = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      <Case name="Default (dismiss replaces leading icon on hover)"><Example /></Case>
      <Case name="With leading and trailing slots">
        <Example leading={<Button variant="ghost" isIconOnly aria-label="Toggle sidebar"><AppIcon icon="sidebar" /></Button>} />
      </Case>
      <Case name="Image instead of an icon or emoji"><Example initial={WITH_IMAGE} /></Case>
      <Case name="Long title, one tab"><Example initial={[{ id: 'long', title: 'A very long note title that must be cut short', icon: 'note' }]} /></Case>
      <Case name="Split tab (two panes, each closes on its own)"><SplitExample paneCount={2} /></Case>
      <Case name="Split tab (three panes: inactive panes are icon-only)"><SplitExample paneCount={3} /></Case>
      <Case name="Overflowing strip (edge fade gradient, + button always visible)"><Example initial={MANY} /></Case>
    </div>
  ),
};

export const SelectAndClose = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole('group', { name: 'Open tabs' });
    const first = within(group).getByRole('button', { name: 'New Note', exact: true });
    const second = within(group).getByRole('button', { name: 'Apple pie recipes', exact: true });
    expect(first).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(second);
    expect(second).toHaveAttribute('aria-pressed', 'true');
    // Keyboard: Tab reaches each tab, Enter selects it.
    first.focus();
    await userEvent.keyboard('{Enter}');
    expect(first).toHaveAttribute('aria-pressed', 'true');
    // Closing never selects the tab it sits in.
    const templates = within(group).getByRole('button', { name: 'Templates', exact: true });
    const dismiss = within(group).getByRole('button', { name: 'Close Templates' });
    expect(templates.contains(dismiss)).toBe(false);
    await userEvent.hover(templates);
    await userEvent.click(dismiss);
    expect(group.querySelectorAll('[aria-pressed]')).toHaveLength(2);
    expect(first).toHaveAttribute('aria-pressed', 'true');
  },
};

function HeaderGeometryExample() {
  const [revealed, setRevealed] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [selected, setSelected] = useState('apple');
  const slot = useRef(null);
  const floating = useSidebarReveal(document, !sidebarVisible, slot);
  return (
    <div style={{ width: 720 }}>
      <label><input type="checkbox" checked={revealed} onChange={event => setRevealed(event.target.checked)} />Show window tabs</label>
      <div className="window-shell native-window-shell" style={{ height: 260, marginTop: 12, overflow: 'clip' }}>
        <div className="workspace" data-sidebar-collapsed={!sidebarVisible} data-sidebar-floating={floating ? '' : undefined}>
          <div ref={slot} className="workspace__sidebar-slot" id="geometry-sidebar" inert={sidebarVisible || floating ? undefined : ''}>
            <Sidebar controls={<>
              <SidebarToggle visible={sidebarVisible} sidebarId="geometry-sidebar" onToggle={() => setSidebarVisible(value => !value)} />
              <Button size="medium" isIconOnly aria-label="Search"><AppIcon icon="magnifyingGlass" /></Button>
              <SidebarHistory />
            </>} footer={<><SidebarSpaceMenu name="Personal" /><SidebarCreateMenu /></>} />
          </div>
          <main className="page-area" data-tabs-revealed={revealed ? '' : undefined}>
            <div className="window-tabs-bar">
              <WindowTabs
                value={selected}
                onValueChange={setSelected}
                aria-label="Header geometry tabs"
                trailing={<Button size="medium" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button>}
              >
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
  render: () => <SplitExample paneCount={2} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole('group', { name: 'Open tabs with a split' });
    expect(group.querySelectorAll('[aria-pressed]')).toHaveLength(3);
    const survivor = within(group).getByRole('button', { name: 'Shopping list', exact: true });
    const survivorId = survivor.id;
    // Keyboard-close one half; the other stays selected and keeps its pane identity.
    const dismiss = within(group).getByRole('button', { name: 'Close Apple pie recipes' });
    dismiss.focus();
    await userEvent.keyboard('{Enter}');
    expect(group.querySelectorAll('[aria-pressed]')).toHaveLength(2);
    const remaining = within(group).getByRole('button', { name: 'Shopping list', exact: true });
    expect(remaining).toHaveAttribute('aria-pressed', 'true');
    expect(remaining.id).toBe(survivorId);
  },
};
