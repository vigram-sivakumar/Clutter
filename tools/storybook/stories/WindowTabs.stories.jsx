import React, { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { WindowTab, WindowTabs } from '../../../packages/ui/src/components/window-tabs/WindowTabs.jsx';
import { AppIcon } from '../../../packages/ui/src/components/icon/AppIcon.jsx';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { IdentityImageContext } from '../../../packages/ui/src/components/icon/IdentityImageContext.ts';
import { WindowTabsMenu } from '../../../packages/ui/src/components/window-tabs/WindowTabsMenu.jsx';
import { Case } from '../storyHelpers.jsx';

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

function Example({ initial = INITIAL, initialClosed = [], withActions = true, withClose = true, closeInPlaceOfIcon = false }) {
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
  return (
    <IdentityImageContext.Provider value={() => MOCK_IMAGE}>
    <div style={{ width: 520 }}>
      <WindowTabs
        value={value}
        onValueChange={setValue}
        aria-label="Open tabs"
        actions={withActions ? <Button variant="ghost" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button> : null}
        showOverflowAction={closed.length > 0}
        overflowAction={<WindowTabsMenu tabs={tabs.map(tab => ({ ...tab, iconImage: tab.image }))} onSelect={setValue} closedTabs={closed.map(tab => ({ ...tab, iconImage: tab.image }))} onReopen={reopen} onClose={close} />}
      >
        {tabs.map(tab => (
          <WindowTab
            key={tab.id}
            value={tab.id}
            leading={tab.icon || tab.emoji || tab.image ? <AppIcon icon={tab.icon} emoji={tab.emoji} iconImage={tab.image} /> : null}
            leadingOnHover={closeInPlaceOfIcon ? closeButton(tab) : undefined}
            actions={withClose && !closeInPlaceOfIcon ? <Button size="xs" isIconOnly aria-label={`Close ${tab.title}`} onClick={() => close(tab.id)}><AppIcon icon="dismiss" /></Button> : null}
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

// Normal, split (two, three and four panes) and compact split tabs together, in a strip that scrolls (and fades at an edge with more tabs) instead of hiding the tabs that do not fit.
const MIXED = [
  { id: 'm1', title: 'New Note', icon: 'note' },
  { id: 'm2', panes: [{ id: 'm2a', title: 'Apple pie recipes', emoji: '🍎' }, { id: 'm2b', title: 'Shopping list' }] },
  { id: 'm3', title: 'Trip to Lisbon', icon: 'note' },
  { id: 'm4', title: 'Garden plan', icon: 'note', emoji: '🌱' },
  { id: 'm5', compact: true, panes: [{ id: 'm5a', title: 'Budget 2027' }, { id: 'm5b', title: 'Reading list', emoji: '📚' }] },
  { id: 'm6', title: 'Meeting notes', icon: 'note' },
  { id: 'm7', title: 'Templates', icon: 'template' },
  { id: 'm8', title: 'Weekend itinerary', icon: 'note' },
  // Splits of more than two panes: three are compact on their own (one share wide), four take two shares so the active title keeps room.
  { id: 'm9', panes: [{ id: 'm9a', title: 'Pasta night', emoji: '🍝' }, { id: 'm9b', title: 'Ideas' }, { id: 'm9c', title: 'Packing list' }] },
  { id: 'm10', panes: [{ id: 'm10a', title: 'Roadmap' }, { id: 'm10b', title: 'Notes from Monday' }, { id: 'm10c', title: 'Hiring plan', emoji: '🧭' }, { id: 'm10d', title: 'Retro' }] },
];

function ScrollExample({ width = 520, withMenu = false }) {
  const [items, setItems] = useState(MIXED);
  const [value, setValue] = useState(MIXED[0].id);
  const [activePanes, setActivePanes] = useState({});
  const closeTab = id => {
    const next = items.filter(tab => tab.id !== id);
    setItems(next);
    if (value === id) setValue(next[0]?.id);
  };
  // Closing a pane leaves the tab; closing the last but one turns it back into an ordinary tab.
  const closePane = (tabId, paneId) => setItems(current => current.map(tab => {
    if (tab.id !== tabId) return tab;
    const panes = tab.panes.filter(pane => pane.id !== paneId);
    return panes.length > 1 ? { ...tab, panes } : { id: tab.id, title: panes[0].title, emoji: panes[0].emoji, icon: 'note' };
  }));
  const closeButton = (label, onClick) => <Button size="xs" isIconOnly aria-label={`Close ${label}`} onClick={onClick}><AppIcon icon="dismiss" /></Button>;
  return (
    <div style={{ width }}>
      <WindowTabs value={value} onValueChange={setValue} aria-label="Open tabs, scrolling" overflow="scroll"
        actions={<Button variant="ghost" isIconOnly aria-label="New tab"><AppIcon icon="plus" /></Button>}
        overflowAction={withMenu ? (
          <WindowTabsMenu
            tabs={items.map(tab => ({ id: tab.id, title: tab.panes ? tab.panes.map(pane => pane.title).join(' + ') : tab.title, icon: tab.icon ?? 'note', emoji: tab.emoji }))}
            onSelect={setValue}
            onClose={closeTab}
          />
        ) : undefined}>
        {items.map(tab => tab.panes ? (
          <WindowTab key={tab.id} value={tab.id} compact={tab.compact}
            panes={tab.panes.map(pane => ({ id: pane.id, leading: <AppIcon icon="note" emoji={pane.emoji} />, leadingOnHover: closeButton(pane.title, () => closePane(tab.id, pane.id)), title: pane.title }))}
            activePane={activePanes[tab.id] ?? tab.panes[0].id}
            onPaneSelect={pane => setActivePanes(current => ({ ...current, [tab.id]: pane }))} />
        ) : (
          <WindowTab key={tab.id} value={tab.id} leading={<AppIcon icon={tab.icon} emoji={tab.emoji} />} leadingOnHover={closeButton(tab.title, () => closeTab(tab.id))}>{tab.title}</WindowTab>
        ))}
      </WindowTabs>
    </div>
  );
}

function SplitExample({ compact, closeAtEnd = false, paneCount = 2 }) {
  const [value, setValue] = useState('split');
  const [panes, setPanes] = useState(SPLIT_PANES.slice(0, paneCount));
  const [pane, setPane] = useState('left');
  const closePane = id => {
    const next = panes.filter(item => item.id !== id);
    setPanes(next);
    if (pane === id) setPane(next[0]?.id);
  };
  const draw = item => <AppIcon icon="note" emoji={item.emoji} />;
  const closeButton = item => <Button size="xs" isIconOnly aria-label={`Close ${item.title}`} onClick={() => closePane(item.id)}><AppIcon icon="dismiss" /></Button>;
  const only = panes.length === 1 ? panes[0] : null;
  // Compact shows only the active pane's title, so only it has room for a dismiss at its end; the icon-only panes swap theirs in.
  const isCompact = compact ?? panes.length > 2;
  return (
    <div style={{ width: 520 }}>
      <WindowTabs value={value} onValueChange={setValue} aria-label="Open tabs with a split">
        <WindowTab value="note" leading={<AppIcon icon="note" />}>New Note</WindowTab>
        {/* Closing a pane leaves the tab; closing the last but one turns it back into an ordinary tab. */}
        {panes.length > 1 ? (
          <WindowTab
            value="split"
            compact={compact}
            panes={panes.map(item => ({ id: item.id, leading: draw(item), title: item.title, ...(closeAtEnd && !(isCompact && item.id !== pane) ? { actions: closeButton(item) } : { leadingOnHover: closeButton(item) }) }))}
            activePane={pane}
            onPaneSelect={setPane}
          />
        ) : only && (
          <WindowTab value="split" leading={draw(only)} {...(closeAtEnd ? { actions: closeButton(only) } : { leadingOnHover: closeButton(only) })}>{only.title}</WindowTab>
        )}
      </WindowTabs>
    </div>
  );
}

export const Variants = {
  render: () => (
    <div style={{ display: 'grid', gap: 20 }}>
      <Case name="Close at the end of the tab"><Example /></Case>
      <Case name="Close replaces the icon"><Example closeInPlaceOfIcon /></Case>
      <Case name="Tab list with a Recently closed section (click the tabs button)"><Example initialClosed={RECENTLY_CLOSED} /></Case>
      <Case name="Image instead of an icon or emoji"><Example initial={WITH_IMAGE} /></Case>
      <Case name="Image, close replaces the image"><Example initial={WITH_IMAGE} closeInPlaceOfIcon /></Case>
      <Case name="Split tab, both titles"><SplitExample /></Case>
      <Case name="Split tab, close at the end of each pane"><SplitExample closeAtEnd /></Case>
      <Case name="Three panes: compact on their own"><SplitExample paneCount={3} /></Case>
      <Case name="Four panes: compact on their own"><SplitExample paneCount={4} /></Case>
      <Case name="Split tab, compact (icons, active title only)"><SplitExample compact /></Case>
      <Case name="Split tab, compact, close at the end of each pane"><SplitExample compact closeAtEnd /></Case>
      <Case name="Three panes, close at the end of each pane"><SplitExample paneCount={3} closeAtEnd /></Case>
      <Case name="Scrolling strip with the tab list button (the app passes overflowAction)"><ScrollExample withMenu /></Case>
      <Case name="Scrolling strip without it (the app leaves overflowAction out)"><ScrollExample /></Case>
      <Case name="Scrolling strip, narrower, with the tab list button"><ScrollExample width={360} withMenu /></Case>
      <Case name="Tabs overflow: tabs that do not fit are hidden, and the tab list button opens a searchable list of all"><Example initial={MANY} /></Case>
      <Case name="one tab"><Example initial={INITIAL.slice(0, 1)} /></Case>
      <Case name="long title"><Example initial={[{ id: 'long', title: 'A very long note title that must be cut short', icon: 'note' }, INITIAL[1]]} /></Case>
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
