// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { Footer } from './Footer';
import { SettingsDialog } from './SettingsDialog';
import { LEGAL_LINKS } from '@core/legalLinks';

const openExternalUrl = vi.hoisted(() => vi.fn<(url: string) => Promise<void>>());
vi.mock('@shared/native-interaction/openExternalUrl', () => ({ openExternalUrl: (url: string) => openExternalUrl(url) }));
import { SettingsDialogStateProvider } from '@features/settings/SettingsDialogState';
import type { SpaceAvatarValue } from '@components/space-avatar/SpaceAvatar';
import type { CollectionEntryModel } from '@features/collection/page/CollectionEntryModel';
import type { TemplatesSource } from '@features/settings/preferred-templates/PreferredTemplates';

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

interface Props {
  vaultFolderName?: string;
  spaceName?: string;
  avatar?: SpaceAvatarValue;
  spaces?: { path: string; name: string; avatar?: SpaceAvatarValue }[];
  activeSpacePath?: string;
  onSwitchSpace?: (path: string) => void;
  onRemoveSpace?: (path: string) => void;
  onRenameActiveSpace?: (newName: string) => Promise<{ error?: string }>;
  onRenameInactiveSpace?: (path: string, newName: string) => Promise<{ error?: string }>;
  onChangeActiveSpaceAvatar?: (avatar: { type: 'emoji'; emoji: string } | { type: 'image'; src: string } | undefined) => Promise<{ error?: string }>;
  onChangeInactiveSpaceAvatar?: (path: string, avatar: { type: 'emoji'; emoji: string } | { type: 'image'; src: string } | undefined) => Promise<{ error?: string }>;
  templates?: TemplatesSource;
}

/** The footer and the Settings dialog as AppShell mounts them: siblings under one shared dialog state. */
function Harness({ vaultFolderName = 'vault', ...rest }: Props) {
  return (
    <SettingsDialogStateProvider>
      <Footer vaultFolderName={vaultFolderName} onOpenArchive={() => {}} {...rest} />
      <SettingsDialog vaultFolderName={vaultFolderName} {...rest} />
    </SettingsDialogStateProvider>
  );
}
const renderHarness = (props: Props = {}) => render(<Harness {...props} />);

const openSettings = () => {
  fireEvent.click(document.querySelector('.space-selector') as HTMLElement);
  fireEvent.click(screen.getByText('Settings'));
};

describe('Settings dialog: opening a preferred template', () => {
  it('closes the Settings dialog and opens the template', async () => {
    // The Theme setting on the Preferences page reads the system color scheme.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const onOpenTemplate = vi.fn();
    const ids: readonly string[] = ['t1'];
    const template = {
      id: 't1',
      type: 'note',
      icon: 'template',
      emoji: null,
      selected: false,
      onClick: () => {},
      values: { name: 'Meeting' },
    } as unknown as CollectionEntryModel;
    const view = renderHarness({
      templates: {
        getTemplates: () => [template],
        onCreateTemplate: () => {},
        onOpenTemplate,
        preferred: { getIds: () => ids, add: () => {}, remove: () => {}, subscribe: () => () => {} },
      },
    });
    fireEvent.click(view.container.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    fireEvent.click(screen.getByText('Daily notes'));
    expect(document.querySelector('.settings')).not.toBeNull();

    fireEvent.click(document.querySelector('.preferred-templates__list .entry') as HTMLElement);

    expect(onOpenTemplate).toHaveBeenCalledWith('t1');
    await waitFor(() => expect(document.querySelector('.settings')).toBeNull());
  });
});

describe('Settings dialog: Spaces', () => {
  const SPACES = [
    { path: '/a', name: 'Alpha' },
    { path: '/b', name: 'Beta' },
  ];

  it('lists every Space in a Spaces section above the pages; clicking one opens its page, and does not switch', () => {
    const onSwitch = vi.fn();
    renderHarness({ vaultFolderName: 'alpha', spaceName: 'Alpha', spaces: SPACES, activeSpacePath: '/a', onSwitchSpace: onSwitch });
    openSettings();

    const sidebar = document.querySelector('.settings-sidebar') as HTMLElement;
    // The first entry is the section's own header.
    const rows = Array.from(sidebar.querySelectorAll('.entry')).slice(1, 3) as HTMLElement[];
    expect(rows.map((row) => row.textContent)).toEqual(['AAlphaCurrent', 'BBeta']);
    const current = within(rows[0]!).getByText('Current').closest('.pill');
    expect(current).toHaveClass('pill', 'pill--small');
    expect(current).not.toHaveClass('pill--accent-subtle', 'pill--accent-solid');
    expect(within(rows[1]!).queryByText('Current')).toBeNull();
    expect(screen.getByText('Spaces').compareDocumentPosition(screen.getByText('General'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );

    fireEvent.click(rows[1]!);

    expect(document.querySelector('.settings-page__title')).toHaveTextContent('Space setting');
    expect(document.querySelector('.settings-page__description')).toBeNull();
    expect(rows[1]).toHaveClass('entry-selected');
    expect(onSwitch).not.toHaveBeenCalled();
  });

  it('a Space switch (which remounts the footer) leaves the dialog the same element, now marking the new Space', () => {
    const tree = (path: string, name: string) => (
      <SettingsDialogStateProvider>
        {/* Keyed like AppLayout: a new Space remounts the footer. The dialog sits outside it. */}
        <Footer key={path} vaultFolderName={name} spaces={SPACES} activeSpacePath={path} onOpenArchive={() => {}} />
        <SettingsDialog vaultFolderName={name} spaces={SPACES} activeSpacePath={path} />
      </SettingsDialogStateProvider>
    );
    const { rerender } = render(tree('/a', 'Alpha'));
    openSettings();
    const dialogContent = document.querySelector('.settings') as HTMLElement;
    rerender(tree('/b', 'Beta'));

    expect(document.querySelector('.settings')).toBe(dialogContent);
    expect(document.querySelector('.settings-sidebar [aria-current]')).toHaveTextContent('Beta');
  });

  it('removing a Space from its page asks first, then forgets that Space and returns to Preferences', async () => {
    const onRemove = vi.fn();
    render(
      <SettingsDialogStateProvider>
        <Footer vaultFolderName="alpha" spaces={SPACES} activeSpacePath="/a" onOpenArchive={() => {}} />
        <SettingsDialog vaultFolderName="alpha" spaces={SPACES} activeSpacePath="/a" onRemoveSpace={onRemove} />
      </SettingsDialogStateProvider>
    );
    openSettings();
    fireEvent.click(screen.getByText('Beta'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove space' }));
    expect(onRemove).not.toHaveBeenCalled();

    const confirmation = screen.getByText('Remove space?').closest('.confirmation') as HTMLElement;
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Remove space' }));

    expect(onRemove).toHaveBeenCalledExactlyOnceWith('/b');
    expect(document.querySelector('.settings-page__title')).toHaveTextContent('Preferences');
  });

  it('keeps the page the user was on', () => {
    const tree = (path: string) => (
      <SettingsDialogStateProvider>
        <Footer key={path} vaultFolderName={path} spaces={SPACES} activeSpacePath={path} onOpenArchive={() => {}} />
        <SettingsDialog vaultFolderName={path} spaces={SPACES} activeSpacePath={path} />
      </SettingsDialogStateProvider>
    );
    const { rerender } = render(tree('/a'));
    openSettings();
    fireEvent.click(screen.getByText('Assets'));

    rerender(tree('/b'));

    expect(document.querySelector('.settings-page__title')).toHaveTextContent('Assets');
  });
});

describe('Settings dialog: renaming from a Space page', () => {
  const SPACES = [
    { path: '/s/Alpha', name: 'Alpha' },
    { path: '/s/Beta', name: 'Beta' },
  ];
  const openSpacePage = (
    name: string,
    onRenameActiveSpace?: (newName: string) => Promise<{ error?: string }>,
    onRenameInactiveSpace?: (path: string, newName: string) => Promise<{ error?: string }>
  ) => {
    renderHarness({ vaultFolderName: 'Alpha', spaces: SPACES, activeSpacePath: '/s/Alpha', onRenameActiveSpace, onRenameInactiveSpace });
    fireEvent.click(document.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    fireEvent.click(within(document.querySelector('.settings-sidebar') as HTMLElement).getByText(name));
  };
  const nameField = () => screen.getByLabelText('Space name') as HTMLInputElement;

  it('the open Space’s name can be edited, and renaming asks the shell once, with the new name', async () => {
    const rename = vi.fn(async () => ({}));
    openSpacePage('Alpha', rename);

    expect(nameField()).toHaveAttribute('readonly'); // until the pencil is clicked
    fireEvent.click(screen.getByRole('button', { name: 'Edit space name' }));
    fireEvent.change(nameField(), { target: { value: 'Journal' } });
    fireEvent.keyDown(nameField(), { key: 'Enter' });

    expect(screen.queryByText('Rename space?')).toBeNull(); // no confirmation while the plain flow is tried out
    await waitFor(() => expect(rename).toHaveBeenCalledExactlyOnceWith('Journal'));
  });

  it('another Space’s page stays read-only, even though a rename handler exists', () => {
    openSpacePage('Beta', vi.fn(async () => ({})));

    expect(nameField()).toHaveAttribute('readonly');
    expect(nameField()).toHaveValue('Beta');
    expect(screen.queryByRole('button', { name: 'Edit space name' })).toBeNull();
  });

  it('without a handler (nowhere to rename) the open Space’s name is read-only too', () => {
    openSpacePage('Alpha');

    expect(nameField()).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Edit space name' })).toBeNull();
  });

  it('a refusal comes back to the page, with the Space still open', async () => {
    openSpacePage('Alpha', async () => ({ error: 'A folder with that name already exists. Choose another name' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit space name' }));
    fireEvent.change(nameField(), { target: { value: 'Beta' } });
    fireEvent.keyDown(nameField(), { key: 'Enter' });

    expect(await screen.findByRole('alert')).toHaveTextContent('already exists');
    expect(document.querySelector('.settings')).not.toBeNull();
  });

  it('removing a Space from its page still works next to renaming', () => {
    const removed = vi.fn();
    renderHarness({
      vaultFolderName: 'Alpha',
      spaces: SPACES,
      activeSpacePath: '/s/Alpha',
      onRenameActiveSpace: async () => ({}),
      onRemoveSpace: removed,
    });
    fireEvent.click(document.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    fireEvent.click(within(document.querySelector('.settings-sidebar') as HTMLElement).getByText('Beta'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove space' }));
    const confirmation = screen.getByText('Remove space?').closest('.confirmation') as HTMLElement;
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Remove space' }));

    expect(removed).toHaveBeenCalledExactlyOnceWith('/s/Beta');
  });

  it('another Space’s page is editable too once there is a way to rename it, and renames THAT Space, not the open one', async () => {
    const renameActive = vi.fn(async () => ({}));
    const renameInactive = vi.fn(async (_path: string, _name: string) => ({}));
    openSpacePage('Beta', renameActive, renameInactive);

    expect(nameField()).toHaveValue('Beta');
    fireEvent.click(screen.getByRole('button', { name: 'Edit space name' }));
    fireEvent.change(nameField(), { target: { value: 'Gamma' } });
    fireEvent.keyDown(nameField(), { key: 'Enter' });

    await waitFor(() => expect(renameInactive).toHaveBeenCalledExactlyOnceWith('/s/Beta', 'Gamma'));
    expect(renameActive).not.toHaveBeenCalled();
  });

  it('the open Space’s page still renames through the active handler, not the inactive one', async () => {
    const renameActive = vi.fn(async () => ({}));
    const renameInactive = vi.fn(async (_path: string, _name: string) => ({}));
    openSpacePage('Alpha', renameActive, renameInactive);

    fireEvent.click(screen.getByRole('button', { name: 'Edit space name' }));
    fireEvent.change(nameField(), { target: { value: 'Journal' } });
    fireEvent.keyDown(nameField(), { key: 'Enter' });

    await waitFor(() => expect(renameActive).toHaveBeenCalledExactlyOnceWith('Journal'));
    expect(renameInactive).not.toHaveBeenCalled();
  });

  it('a refusal for another Space is shown on its page, with that Space still selected', async () => {
    openSpacePage('Beta', undefined, async () => ({ error: 'A folder with that name already exists. Choose another name' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit space name' }));
    fireEvent.change(nameField(), { target: { value: 'Alpha' } });
    fireEvent.keyDown(nameField(), { key: 'Enter' });

    expect(await screen.findByRole('alert')).toHaveTextContent('already exists');
    expect(nameField()).toHaveValue('Beta');
  });

  it('a Space’s page shows its avatar, drawn by the shared SpaceAvatar: the initial for one with none, its emoji for one with one', () => {
    renderHarness({
      vaultFolderName: 'Alpha',
      spaces: [
        { path: '/s/Alpha', name: 'Alpha' },
        { path: '/s/Beta', name: 'Beta', avatar: { type: 'emoji', emoji: '🍒' } } as { path: string; name: string },
      ],
      activeSpacePath: '/s/Alpha',
    });
    fireEvent.click(document.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    const sidebar = () => document.querySelector('.settings-sidebar') as HTMLElement;

    fireEvent.click(within(sidebar()).getByText('Alpha'));
    expect(document.querySelector('.space-page__avatar .space__initial')).toHaveTextContent('A');

    fireEvent.click(within(sidebar()).getByText('Beta'));
    expect(document.querySelector('.space-page__avatar')).toHaveTextContent('🍒');
  });

  it.each(['/a', '/b'])('retains the selected Settings avatar and its page slot during replacement (%s)', (path) => {
    const props = (src: string): Props => ({
      vaultFolderName: 'Alpha', activeSpacePath: '/a',
      spaces: [
        { path: '/a', name: 'Alpha', avatar: { type: 'image', src: path === '/a' ? src : 'alpha.png' } },
        { path: '/b', name: 'Beta', avatar: { type: 'image', src: path === '/b' ? src : 'beta.png' } },
      ],
      onChangeActiveSpaceAvatar: vi.fn(async () => ({})),
      onChangeInactiveSpaceAvatar: vi.fn(async () => ({})),
    });
    const { rerender } = renderHarness(props('old.png'));
    openSettings();
    const sidebar = document.querySelector('.settings-sidebar')!;
    fireEvent.click(within(sidebar as HTMLElement).getByText(path === '/a' ? 'Alpha' : 'Beta'));
    const slot = document.querySelector('.space-page__avatar')!;
    const group = document.querySelector('.space-page__section .settings-group')!;
    const old = slot.querySelector('img')!;
    fireEvent.load(old);
    rerender(<Harness {...props('new.png')} />);
    expect(document.querySelector('.space-page__avatar')).toBe(slot);
    expect(document.querySelector('.space-page__section .settings-group')).toBe(group);
    expect(slot.querySelector('img[data-thumbnail-retained]')).toBe(old);
    expect(slot.querySelector('.space__initial')).toBeNull();
    const pending = slot.querySelector('img[data-thumbnail-pending]')!;
    expect(pending).toHaveAttribute('src', 'new.png');
    fireEvent.load(pending);
    expect(slot.querySelector('img')).toBe(pending);
    fireEvent.click(within(sidebar as HTMLElement).getByText(path === '/a' ? 'Beta' : 'Alpha'));
    expect(document.querySelector('.space-page__avatar img[data-thumbnail-retained]')).toBeNull();
  });

  it('without a way to change another Space’s avatar, only the open Space’s page offers it, and Remove follows whether it has one', async () => {
    const change = vi.fn(async (_avatar: unknown) => ({}));
    renderHarness({
      vaultFolderName: 'Alpha',
      avatar: { type: 'emoji', emoji: '🍒' },
      spaces: [
        { path: '/s/Alpha', name: 'Alpha' },
        { path: '/s/Beta', name: 'Beta' },
      ],
      activeSpacePath: '/s/Alpha',
      onChangeActiveSpaceAvatar: change,
    });
    fireEvent.click(document.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    const sidebar = () => document.querySelector('.settings-sidebar') as HTMLElement;

    fireEvent.click(within(sidebar()).getByText('Alpha'));
    fireEvent.click(screen.getByRole('button', { name: 'Change avatar' }));
    expect(screen.getByRole('button', { name: 'Remove avatar' })).toBeEnabled(); // it has an emoji
    fireEvent.click(screen.getByRole('button', { name: 'Remove avatar' }));
    await waitFor(() => expect(change).toHaveBeenCalledExactlyOnceWith(undefined));

    fireEvent.click(within(sidebar()).getByText('Beta'));
    expect(screen.queryByRole('button', { name: 'Change avatar' })).toBeNull();
  });

  function openBetaPage(props: Props) {
    renderHarness({
      vaultFolderName: 'Alpha',
      avatar: { type: 'emoji', emoji: '🌿' },
      spaces: [
        { path: '/s/Alpha', name: 'Alpha', avatar: { type: 'emoji', emoji: '🌿' } },
        { path: '/s/Beta', name: 'Beta', avatar: { type: 'emoji', emoji: '🍒' } },
      ],
      activeSpacePath: '/s/Alpha',
      ...props,
    });
    fireEvent.click(document.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    fireEvent.click(within(document.querySelector('.settings-sidebar') as HTMLElement).getByText('Beta'));
  }

  it('another Space’s avatar is changed through the inactive handler, for THAT Space, and never the open Space’s', async () => {
    const active = vi.fn(async (_avatar: unknown) => ({}));
    const inactive = vi.fn(async (_path: string, _avatar: unknown) => ({}));
    openBetaPage({ onChangeActiveSpaceAvatar: active, onChangeInactiveSpaceAvatar: inactive });

    fireEvent.click(screen.getByRole('button', { name: 'Change avatar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove avatar' }));

    await waitFor(() => expect(inactive).toHaveBeenCalledExactlyOnceWith('/s/Beta', undefined));
    expect(active).not.toHaveBeenCalled();
  });

  it('the open Space still changes through the active handler when an inactive one exists', async () => {
    const active = vi.fn(async (_avatar: unknown) => ({}));
    const inactive = vi.fn(async (_path: string, _avatar: unknown) => ({}));
    openBetaPage({ onChangeActiveSpaceAvatar: active, onChangeInactiveSpaceAvatar: inactive });
    fireEvent.click(within(document.querySelector('.settings-sidebar') as HTMLElement).getByText('Alpha'));

    fireEvent.click(screen.getByRole('button', { name: 'Change avatar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove avatar' }));

    await waitFor(() => expect(active).toHaveBeenCalledExactlyOnceWith(undefined));
    expect(inactive).not.toHaveBeenCalled();
  });

  it('a refused change of another Space’s avatar is shown on its page', async () => {
    const inactive = vi.fn(async (_path: string, _avatar: unknown) => ({ error: 'Couldn’t save the space settings' }));
    openBetaPage({ onChangeInactiveSpaceAvatar: inactive });

    fireEvent.click(screen.getByRole('button', { name: 'Change avatar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove avatar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save the space settings');
  });
});

describe('Settings dialog: About legal links and contact', () => {
  it('opens About from Help, keeps Settings mounted while launching all legal documents and closes Settings on Escape', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false, addEventListener: () => {}, removeEventListener: () => {},
    }));
    openExternalUrl.mockReset().mockResolvedValue(undefined);
    renderHarness();
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    fireEvent.click(within(screen.getByRole('menu')).getByText('Contact Us'));
    const settings = document.querySelector('.settings');
    expect(settings).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join Discord' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send email' })).toBeInTheDocument();
    const about = within(screen.getByRole('tablist', { name: 'Settings sections' })).getByRole('tab', { name: 'About' });
    act(() => about.focus());
    let previous: HTMLElement = about;
    for (const name of ['Software license', 'Privacy policy', 'Third-party licenses']) {
      const link = screen.getByRole('link', { name });
      expect(link.tagName).toBe('BUTTON');
      expect(link).toHaveClass('button--link', 'button--primary');
      fireEvent.keyDown(previous, { key: 'Tab' });
      expect(link).toHaveFocus();
      fireEvent.click(link, { detail: 0 });
      expect(document.querySelector('.settings')).toBe(settings);
      previous = link;
    }
    const discord = screen.getByRole('button', { name: 'Join Discord' });
    const email = screen.getByRole('button', { name: 'Send email' });
    fireEvent.keyDown(previous, { key: 'Tab' });
    expect(discord).toHaveFocus();
    fireEvent.keyDown(discord, { key: 'Tab' });
    expect(email).toHaveFocus();
    fireEvent.keyDown(email, { key: 'Tab', shiftKey: true });
    expect(discord).toHaveFocus();
    fireEvent.keyDown(discord, { key: 'Tab', shiftKey: true });
    expect(previous).toHaveFocus();
    expect(openExternalUrl.mock.calls).toEqual([[LEGAL_LINKS.softwareLicense], [LEGAL_LINKS.privacyPolicy], [LEGAL_LINKS.thirdPartyLicenses]]);
    expect(screen.queryByRole('dialog', { name: 'Software license' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('.settings')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    fireEvent.click(within(screen.getByRole('menu')).getByText('Contact Us'));
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
  });
});

// Real Settings wiring: local navigation owns focus only; the modal
// sequential order includes the page controls and close affordance.
describe('Settings dialog: composite navigation', () => {
  it('enters at the selected page, separates focus from activation, and traverses the page in both directions', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const view = renderHarness();
    fireEvent.click(view.container.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    const surface = screen.getByRole('dialog', { name: 'Settings' });
    const sidebar = within(screen.getByRole('tablist', { name: 'Settings sections' }));
    const preferences = sidebar.getByRole('tab', { name: 'Preferences' });
    const notes = sidebar.getByRole('tab', { name: 'Notes' });
    const daily = sidebar.getByRole('tab', { name: 'Daily notes' });
    const close = screen.getByRole('button', { name: 'Close settings' });
    expect(surface).toHaveFocus();
    expect(preferences).toHaveAttribute('aria-selected', 'true');
    expect(sidebar.getAllByRole('tab').filter(row => row.tabIndex === 0)).toEqual([preferences]);
    fireEvent.keyDown(surface, { key: 'Tab' });
    expect(preferences).toHaveFocus();
    fireEvent.keyDown(preferences, { key: 'ArrowDown' });
    expect(notes).toHaveFocus();
    expect(notes).toHaveAttribute('aria-selected', 'false');
    expect(preferences).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Preferences' })).toBeInTheDocument();
    fireEvent.keyDown(notes, { key: 'Tab' });
    const theme = screen.getByRole('button', { name: /^Theme:/ });
    expect(theme).toHaveFocus();
    fireEvent.keyDown(theme, { key: 'Tab', shiftKey: true });
    expect(preferences).toHaveFocus();
    fireEvent.keyDown(preferences, { key: 'ArrowDown' });
    fireEvent.keyDown(notes, { key: 'Enter' });
    expect(screen.getByRole('tabpanel', { name: 'Notes' })).toBeInTheDocument();
    expect(notes).toHaveAttribute('aria-selected', 'true');
    expect(notes).toHaveFocus();
    fireEvent.keyDown(notes, { key: 'ArrowDown' });
    expect(daily).toHaveFocus();
    expect(notes).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(daily, { key: ' ' });
    expect(screen.getByRole('tabpanel', { name: 'Daily notes' })).toBeInTheDocument();
    expect(daily).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(daily, { key: 'Tab', shiftKey: true });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(daily).toHaveFocus();
    fireEvent.keyDown(daily, { key: 'Escape' });
    expect(document.querySelector('.settings')).toBeNull();

    // The page persists; navigation focus itself does not.
    fireEvent.click(view.container.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    const reopened = screen.getByRole('dialog', { name: 'Settings' });
    expect(reopened).toHaveFocus();
    const selected = within(reopened).getByRole('tab', { name: 'Daily notes', selected: true });
    fireEvent.keyDown(reopened, { key: 'Tab' });
    expect(selected).toHaveFocus();
    reopened.focus();
    fireEvent.keyDown(reopened, { key: 'Tab', shiftKey: true });
    expect(within(reopened).getByRole('button', { name: 'Close settings' })).toHaveFocus();
  });
});


describe('Settings dialog: scoped choice menu', () => {
  it('places the actual Theme choice inside the surviving modal and Escape returns to its trigger', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    const view = renderHarness();
    fireEvent.click(view.container.querySelector('.space-selector') as HTMLElement);
    fireEvent.click(screen.getByText('Settings'));
    const owner = screen.getByRole('dialog', { name: 'Settings' });
    const trigger = screen.getByRole('button', { name: /^Theme:/ });
    const originalLabel = trigger.getAttribute('aria-label');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu.closest('.overlay')?.parentElement).toBe(owner);
    expect(document.activeElement).toBe(menu);
    const current = menu.querySelector<HTMLElement>('[aria-current="true"]')!;
    expect(current).not.toBeNull();
    expect(menu).toHaveAttribute('aria-activedescendant', current.id);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(owner.isConnected).toBe(true);
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-label')).toBe(originalLabel);
  });
});
