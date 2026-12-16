// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Timing is covered by useInitialLoadingFrame.test.ts; these tests exercise Space lifecycle.
const startup = vi.hoisted(() => ({ phase: 'done' as 'holding' | 'fading' | 'done' }));
vi.mock('./useInitialLoadingFrame', () => ({ useInitialLoadingFrame: () => startup.phase }));

const bootstrap = vi.fn();
vi.mock('../core/application/Application', () => ({
  Application: { bootstrap: (...args: unknown[]) => bootstrap(...args) },
}));
const tauri = vi.hoisted(() => ({
  isTauri: false,
  invoke: vi.fn(),
  openDialog: vi.fn(),
  mkdir: vi.fn(),
  /** The backend's `create_space_folder` (it makes the folder and grants it): called with the trimmed name. */
  createFolder: vi.fn(),
  /** The backend's `check_space_filesystem`: answers for the picked folder's path (APFS unless a test says otherwise). */
  checkFilesystem: vi.fn(),
}));
/** The `space` profile each folder carries in its own `.clutter/workspace.json` (read-only to the shell). */
type TestAvatar =
  { type: 'emoji'; emoji: string } | { type: 'image'; src: string };
const profileFiles = vi.hoisted(
  () => new Map<string, { id: string; avatar?: TestAvatar }>()
);
const readProfile = vi.hoisted(() => vi.fn());
vi.mock(
  '../core/application/space/SpaceProfileStore',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../core/application/space/SpaceProfileStore')
    >()),
    readSpaceProfile: (_fs: unknown, root: string) => readProfile(root),
  })
);
/** Per-path overrides for the folder probe, on top of the name-based default below. */
const probeOverrides = vi.hoisted(() => new Map<string, string>());
vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => tauri.isTauri,
  convertFileSrc: (path: string) => `asset://localhost${path}`,
  invoke: async (...args: unknown[]) =>
    args[0] === 'create_space_folder'
      ? tauri.createFolder((args[1] as { name: string }).name)
      : args[0] === 'check_space_filesystem'
        ? tauri.checkFilesystem((args[1] as { path: string }).path)
        : tauri.invoke(...args),
}));
// Stand in only for the native update menu delivery; preserve all other event behavior.
const updateMenu = vi.hoisted(() => ({ fire: undefined as (() => void) | undefined }));
vi.mock('@tauri-apps/api/event', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tauri-apps/api/event')>();
  return {
    ...actual,
    listen: <T,>(event: string, handler: import('@tauri-apps/api/event').EventCallback<T>, options?: Parameters<typeof actual.listen>[2]) => {
      if (event !== 'menu:check-for-updates') return actual.listen(event, handler, options);
      updateMenu.fire = () => handler({ event, id: 1, payload: undefined as T });
      return Promise.resolve(() => { updateMenu.fire = undefined; });
    },
  };
});
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: async () => '/Users/me/Documents/',
  homeDir: async () => '/Users/me',
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: (...args: unknown[]) => tauri.mkdir(...args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: (...args: unknown[]) => tauri.openDialog(...args),
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: async () => () => {},
    destroy: async () => {},
  }),
}));
vi.mock('../core/vault/providers/probeSpaceFolder', () => ({
  probeSpaceFolder: vi.fn(async (path: string) => {
    const override = probeOverrides.get(path);
    if (override) return override;
    if (path.includes('Denied')) return 'unavailable';
    return path.includes('Missing') ? 'missing' : 'available';
  }),
}));
// The Welcome screen must never reach Unsplash: the mocked API only lets a test assert it was not called.
const unsplash = vi.hoisted(() => ({ search: vi.fn(), track: vi.fn() }));
vi.mock('../core/integrations/unsplash/UnsplashApi', () => ({
  searchPhotos: (...args: unknown[]) => unsplash.search(...args),
  trackPhotoDownload: (...args: unknown[]) => unsplash.track(...args),
}));
vi.mock('./frontendReady', () => ({ useFrontendReady: vi.fn() }));
vi.mock('./scheduleAfterFirstPaint', () => ({
  scheduleAfterFirstPaint: () => () => {},
}));
vi.mock('./layouts/app-layout/AppLayout', async () => {
  const { useSpaces } = await import('./spaces/SpacesContext');
  const { useSharedSettingsDialogState } = await import('../features/settings/SettingsDialogState');
  return {
    AppLayout: ({
      application,
      narrowSidebarOverride,
      onNarrowSidebarOverrideChange,
    }: {
      application: { vault: { root: string } };
      narrowSidebarOverride?: boolean | null;
      onNarrowSidebarOverrideChange?: (override: boolean | null) => void;
    }) => {
      const spaces = useSpaces();
      const settings = useSharedSettingsDialogState();
      return (
        <div>
          <div data-testid="open-root">{application.vault.root}</div>
          <button onClick={() => { settings?.setPageId('about'); settings?.setOpen(true); }}>open-about</button>
          <div data-testid="narrow-override">
            {String(narrowSidebarOverride)}
          </div>
          <button onClick={() => onNarrowSidebarOverrideChange?.(true)}>
            open-narrow-sidebar
          </button>
          <button onClick={() => spaces?.onSwitchSpace('/Other')}>
            switch-other
          </button>
          <button onClick={() => spaces?.onSwitchSpace('/Missing')}>
            switch-missing
          </button>
          <button onClick={() => spaces?.onSwitchSpace('/Broken')}>
            switch-broken
          </button>
          <button onClick={() => spaces?.onSwitchSpace('/web-dev-vault')}>
            switch-first
          </button>
          <button onClick={() => spaces?.onSwitchSpace('/Third')}>
            switch-third
          </button>
          <button onClick={() => spaces?.onSwitchSpace('/Users/me/Projects/Notes')}>
            switch-notes
          </button>
          <button onClick={() => spaces?.refreshAvailability?.()}>
            refresh-spaces
          </button>
          <button onClick={() => spaces?.onAddSpace?.()}>add-space</button>
          <ul data-testid="space-selector">
            {spaces?.spaces.map((space) => (
              <li
                key={space.path}
                data-path={space.path}
                data-missing={space.missing ? 'true' : undefined}
                data-avatar-src={space.avatar?.type === 'image' ? space.avatar.src : undefined}
              />
            ))}
          </ul>
        </div>
      );
    },
  };
});

import { AppShell } from './AppShell';
import { probeSpaceFolder } from '../core/vault/providers/probeSpaceFolder';
import { VaultRootMissingError } from '../core/vault/providers/VaultRootMissingError';
import { ToastProvider } from '@components/toast/ToastProvider';
import { AtomicNotCommittedError } from '../core/vault/atomic-write/atomicWriteErrors';
import {
  needsReselectOpenedSpaceMessage,
  SpaceFilesystemRefusedError,
  UNCHECKED_OPENED_SPACE_MESSAGE,
  unsupportedOpenedSpaceMessage,
} from '../core/vault/providers/spaceFolders';

interface FakeApplication {
  vault: { root: string };
  readonly spaceProfile: { id: string; avatar?: TestAvatar } | null;
  readonly spaceProfileStore: { subscribe(listener: () => void): () => void };
  readonly profileListeners: Set<() => void>;
  /** The AppShell's loss subscription (Application.onRootLost) and its focus-time check. */
  lostListeners: Set<() => void>;
  onRootLost: (listener: () => void) => () => void;
  verifyRoot: ReturnType<typeof vi.fn>;
  open: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  /** How many notes still hold unsaved changes after a flush (the guard before leaving the Space). */
  checkUnsavedBeforeClose: ReturnType<typeof vi.fn>;
  snapshotUnsavedWork: ReturnType<typeof vi.fn>;
  persistParsedNoteCache: ReturnType<typeof vi.fn>;
  /** The first-run welcome content (ADR-067). */
  welcomeContentService: Record<'install' | 'resumeIfNeeded' | 'verifyInstall' | 'markShown', ReturnType<typeof vi.fn>>;
  applySpaceProfile: ReturnType<typeof vi.fn>;
  workspace: {
    isSidebarVisible: boolean;
    setSidebarVisible: ReturnType<typeof vi.fn>;
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: Error): void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let created: FakeApplication[] = [];
/** Order in which lifecycle calls happened, e.g. "close:/A", "open:/B". */
let events: string[] = [];
/** Roots whose bootstrap waits on a gate the test releases. */
let gates: Map<string, Deferred<void>>;
let openFails: Set<string>;
// A Space's own profile write that fails, by root: the error it fails with.
let profileWriteFails: Map<string, unknown>;

function makeApp(root: string): FakeApplication {
  const lostListeners = new Set<() => void>();
  const profileListeners = new Set<() => void>();
  const app: FakeApplication = {
    vault: { root },
    get spaceProfile() { return profileFiles.get(root) ?? null; },
    profileListeners,
    spaceProfileStore: {
      subscribe: (listener) => {
        profileListeners.add(listener);
        return () => { profileListeners.delete(listener); };
      },
    },
    lostListeners,
    onRootLost: (listener) => {
      lostListeners.add(listener);
      return () => {
        lostListeners.delete(listener);
      };
    },
    verifyRoot: vi.fn(async () => {}),
    open: vi.fn(async () => {
      events.push(`open:${root}`);
      if (openFails.has(root)) throw new Error('watcher failed');
    }),
    close: vi.fn(async () => {
      events.push(`close:${root}`);
    }),
    checkUnsavedBeforeClose: vi.fn(async () => 0),
    snapshotUnsavedWork: vi.fn(async () => true),
    persistParsedNoteCache: vi.fn(async () => {}),
    // The first-run welcome content (ADR-067): nothing to install or resume unless a test says so.
    welcomeContentService: {
      install: vi.fn(async () => ({ status: 'skipped', reason: 'not-empty' })),
      resumeIfNeeded: vi.fn(async () => null),
      verifyInstall: vi.fn(async () => null),
      markShown: vi.fn(async () => {}),
    },
    // The Space's own sidebar state: each Space starts from its saved session (here: open).
    workspace: {
      isSidebarVisible: true,
      setSidebarVisible: vi.fn((visible: boolean) => {
        app.workspace.isSidebarVisible = visible;
        events.push(`sidebar:${root}:${visible}`);
      }),
    },
    // Stands in for the Space writing its own profile: identity always, then the avatar change.
    applySpaceProfile: vi.fn(async (change?: { avatar?: unknown }) => {
      if (profileWriteFails.has(root)) throw profileWriteFails.get(root);
      const current = profileFiles.get(root) ?? { id: `id-of-${root}` };
      const avatar = change?.avatar as
        | { type: 'emoji'; emoji: string }
        | { type: 'image'; sourcePath: string }
        | null
        | undefined;
      const next: { id: string; avatar?: TestAvatar } = { id: current.id };
      if (avatar === undefined) {
        if (current.avatar) next.avatar = current.avatar;
      } else if (avatar?.type === 'emoji') {
        next.avatar = avatar;
      } else if (avatar?.type === 'image') {
        next.avatar = {
          type: 'image',
          src: `Assets/${avatar.sourcePath.split('/').pop()}`,
        };
      }
      profileFiles.set(root, next);
      profileListeners.forEach((listener) => listener());
      return next;
    }),
  };
  created.push(app);
  return app;
}

function seed(paths: string[], activePath: string) {
  window.localStorage.setItem(
    'clutter.spaces.v1',
    JSON.stringify({ paths, activePath })
  );
}

// The Overlay measures itself with ResizeObserver, which jsdom lacks.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

beforeEach(() => {
  startup.phase = 'done';
  tauri.isTauri = false;
  unsplash.search.mockReset().mockResolvedValue([]);
  unsplash.track.mockReset().mockResolvedValue(false);
  tauri.invoke.mockReset();
  tauri.openDialog.mockReset();
  tauri.mkdir.mockReset();
  tauri.checkFilesystem.mockReset();
  tauri.checkFilesystem.mockResolvedValue({ status: 'supported', filesystem: 'apfs' });
  tauri.createFolder.mockReset();
  tauri.createFolder.mockImplementation(
    async (name: string) => `/Users/me/Documents/${name}`
  );
  probeOverrides.clear();
  profileFiles.clear();
  readProfile.mockReset().mockImplementation(async (root: string) => profileFiles.get(root) ?? null);
  created = [];
  events = [];
  gates = new Map();
  openFails = new Set();
  profileWriteFails = new Map();
  window.localStorage.clear();
  bootstrap.mockImplementation(async (root: string) => {
    events.push(`bootstrap:${root}`);
    await gates.get(root)?.promise;
    if (root.endsWith('/Broken')) throw new Error('scan failed');
    // The fs plugin rejects with plain strings, not Error objects.
    if (root.endsWith('/Stringy')) throw 'Permission denied (os error 13)';
    return makeApp(root);
  });
});

afterEach(() => {
  cleanup();
  bootstrap.mockReset();
});

const OPENING = 'Opening Clutter…';

describe('AppShell: startup', () => {
  it.each(['todays-note', 'last-opened-note'])('ignores retired sidebar keys but passes the startup note strategy %s', async (startup) => {
    const root = '/Users/me/Active';
    tauri.isTauri = true;
    seed([root], root);
    localStorage.setItem('clutter-default-sidebar-tab', 'tasks');
    localStorage.setItem('clutter-use-last-sidebar-tab', 'false');
    localStorage.setItem('clutter-startup-behavior', startup);
    render(<ToastProvider><AppShell /></ToastProvider>);
    await screen.findByTestId('open-root');
    expect(created[0]!.open).toHaveBeenCalledWith({ startup });
    expect(localStorage.getItem('clutter-default-sidebar-tab')).toBe('tasks');
    expect(localStorage.getItem('clutter-use-last-sidebar-tab')).toBe('false');
  });

  it('prepares an inactive Space’s image access before publishing its avatar, without opening it', async () => {
    tauri.isTauri = true;
    seed(['/Users/me/Active', '/Users/me/Other'], '/Users/me/Active');
    profileFiles.set('/Users/me/Other', {
      id: 'other', avatar: { type: 'image', src: 'Assets/avatar.png' },
    });
    const imageAccess = deferred<void>();
    tauri.invoke.mockImplementation(async (command: string, args?: { vaultRoot?: string }) => {
      if (command === 'allow_vault_asset_scope' && args?.vaultRoot === '/Users/me/Other') {
        await imageAccess.promise;
      }
    });
    render(<ToastProvider><AppShell /></ToastProvider>);
    await screen.findByTestId('open-root');
    await waitFor(() => expect(tauri.invoke).toHaveBeenCalledWith(
      'allow_vault_asset_scope', { vaultRoot: '/Users/me/Other' }
    ));
    const row = () => screen.getByTestId('space-selector').querySelector('[data-path="/Users/me/Other"]');
    expect(row()).not.toHaveAttribute('data-avatar-src');
    await act(async () => imageAccess.resolve());
    await waitFor(() => expect(row()).toHaveAttribute('data-avatar-src', '/Users/me/Other/Assets/avatar.png'));
    expect(bootstrap.mock.calls.map(([root]) => root)).toEqual(['/Users/me/Active']);
  });

  it('updates the avatar immediately on a profile-store change and ignores an older in-flight profile read', async () => {
    tauri.isTauri = true;
    const root = '/Users/me/Active';
    seed([root], root);
    const original = { id: 'active', avatar: { type: 'image' as const, src: 'Assets/avatar.jpg' } };
    profileFiles.set(root, original);
    render(<ToastProvider><AppShell /></ToastProvider>);
    await screen.findByTestId('open-root');
    const row = () => screen.getByTestId('space-selector').querySelector('[data-path="/Users/me/Active"]');
    await waitFor(() => expect(row()).toHaveAttribute('data-avatar-src', `${root}/Assets/avatar.jpg`));

    const pending = deferred<typeof original>();
    readProfile.mockImplementationOnce(() => pending.promise);
    const readCount = readProfile.mock.calls.length;
    fireEvent.click(screen.getByText('refresh-spaces'));
    await waitFor(() => expect(readProfile.mock.calls.length).toBeGreaterThan(readCount));
    await act(async () => {
      profileFiles.set(root, { id: 'active' });
      created[0]!.profileListeners.forEach((listener) => listener());
    });
    expect(row()).not.toHaveAttribute('data-avatar-src');
    await act(async () => pending.resolve(original));
    expect(row()).not.toHaveAttribute('data-avatar-src');
    expect(bootstrap).toHaveBeenCalledTimes(1);
  });

  it('shows the opening screen until the first Space is ready', async () => {
    const gate = deferred<void>();
    gates.set('/web-dev-vault', gate);
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByRole('progressbar', { name: OPENING })).toBeInTheDocument();
    expect(screen.queryByTestId('open-root')).toBeNull();

    gate.resolve();
    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/web-dev-vault'
    );
    expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
  });

  it('mounts the workspace under the same modal startup cover and reveals it without a remount', async () => {
    startup.phase = 'holding';
    const gate = deferred<void>();
    gates.set('/web-dev-vault', gate);
    const ui = () => <ToastProvider><AppShell /></ToastProvider>;
    const { rerender } = render(ui());
    const loader = await screen.findByRole('progressbar', { name: OPENING });
    expect(screen.queryByTestId('open-root')).toBeNull();
    await act(async () => gate.resolve());
    const workspace = await screen.findByTestId('open-root');
    expect(workspace).toHaveTextContent('/web-dev-vault');
    expect(workspace.closest('[inert]')).not.toBeNull();
    expect(screen.getByRole('progressbar', { name: OPENING })).toBe(loader);
    startup.phase = 'fading';
    rerender(ui());
    expect(loader.closest('.startup-frame')).toHaveAttribute('data-fading', 'true');
    expect(workspace.closest('[inert]')).not.toBeNull();
    startup.phase = 'done';
    rerender(ui());
    expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
    expect(screen.getByTestId('open-root')).toBe(workspace);
    expect(workspace.closest('[inert]')).toBeNull();
  });

  it('shows a full-screen error when the first Space fails to open', async () => {
    seed(['/Broken'], '/Broken');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    expect(await screen.findByText('scan failed')).toBeInTheDocument();
  });
});

describe('AppShell: desktop startup without a hardcoded Space', () => {
  beforeEach(() => {
    tauri.isTauri = true;
  });

  it('with no configured Space, shows the Welcome dialog over the shell and opens nothing', async () => {
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByText('Let’s create a space')).toBeInTheDocument();
    // Presented through the Overlay/Dialog (portal on body), over the still-mounted startup surface.
    expect(
      screen.getByText('Let’s create a space').closest('.overlay')
    ).not.toBeNull();
    expect(
      screen.getByText('Let’s create a space').closest('.dialog')
    ).not.toBeNull();
    expect(document.querySelector('.startup-frame')).not.toBeNull();
    expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
    expect(bootstrap).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('clutter.spaces.v1')).toBeNull();
  });

  it('lets the window be dragged from the Welcome screen: a drag strip over the scrim, none on the dialog itself', async () => {
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText(WELCOME);

    // The dialog's backdrop is a full-screen layer over the frame's own strip, so it carries one.
    const strip = document.querySelector(
      '.overlay__backdrop > [data-tauri-drag-region]'
    );
    expect(strip).not.toBeNull();
    expect(
      document.querySelector('.overlay__surface [data-tauri-drag-region]')
    ).toBeNull();
    expect(
      screen.getByText('Select a folder').closest('[data-tauri-drag-region]')
    ).toBeNull();
    expect(
      screen.getByText(WELCOME).closest('[data-tauri-drag-region]')
    ).toBeNull();
  });

  it('fills the app frame behind the Welcome dialog with the animated gradient, and never searches or tracks Unsplash', async () => {
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('Let’s create a space');

    const frame = document.querySelector('.startup-frame') as HTMLElement;
    expect(frame.querySelector('.gradient-grainy')).not.toBeNull();
    expect(frame.getAttribute('data-backdrop')).toBeNull();
    expect(frame.style.backgroundImage).toBe('');
    expect(unsplash.search).not.toHaveBeenCalled();
    expect(unsplash.track).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /Unsplash/ })).toBeNull();
    // The dialog is portalled to <body>, outside (and above) the frame; the frame holds no workspace.
    expect(frame.contains(screen.getByText('Let’s create a space'))).toBe(
      false
    );
    expect(screen.queryByTestId('open-root')).toBeNull();
    // The scrim is the dialog's own overlay backdrop; the frame adds none, so nothing is dimmed twice.
    expect(document.querySelector('.overlay__backdrop')!.className).toBe(
      'overlay__backdrop overlay__backdrop--tinted'
    );
  });

  it('shows the same background when the configured folder is missing', async () => {
    seed(['/Missing'], '/Missing');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('Let’s create a space');

    expect(
      (document.querySelector('.startup-frame') as HTMLElement).querySelector(
        '.gradient-grainy'
      )
    ).not.toBeNull();
  });

  it('shows no background image on the opening frame, the error frame or the workspace', async () => {
    seed(['/Users/me/Notes'], '/Users/me/Notes');
    const gate = deferred<void>();
    gates.set('/Users/me/Notes', gate);
    const first = render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    await screen.findByRole('progressbar', { name: OPENING });
    expect(
      document.querySelector('.startup-frame')!.getAttribute('data-backdrop')
    ).toBeNull();

    await act(async () => gate.resolve());
    await screen.findByTestId('open-root');
    expect(document.querySelector('.startup-frame')).toBeNull();
    first.unmount();

    seed(['/Users/me/Broken'], '/Users/me/Broken');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('scan failed');
    expect(
      document.querySelector('.startup-frame')!.getAttribute('data-backdrop')
    ).toBeNull();
  });

  it('keeps the dialog open on Escape and on a backdrop click', async () => {
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('Let’s create a space');

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      (document.querySelector('.overlay__backdrop') as HTMLElement).click();
    });

    expect(screen.getByText('Let’s create a space')).toBeInTheDocument();
  });

  it('opens a configured Space normally, without ever showing the Welcome dialog', async () => {
    seed(['/Configured'], '/Configured');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/Configured'
    );
    expect(screen.queryByText('Let’s create a space')).toBeNull();
    expect(bootstrap).toHaveBeenCalledWith('/Configured', expect.anything());
  });

  it('shows no Welcome dialog while a configured Space is still opening', async () => {
    seed(['/Configured'], '/Configured');
    const gate = deferred<void>();
    gates.set('/Configured', gate);
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByRole('progressbar', { name: OPENING })).toBeInTheDocument();
    expect(screen.queryByText('Let’s create a space')).toBeNull();

    await act(async () => gate.resolve());
    expect(await screen.findByTestId('open-root')).toBeInTheDocument();
  });

  it('keeps the existing error and leaves the registry untouched when the configured Space is inaccessible', async () => {
    seed(['/Broken'], '/Broken');
    const before = window.localStorage.getItem('clutter.spaces.v1');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByText('scan failed')).toBeInTheDocument();
    expect(screen.queryByText('Let’s create a space')).toBeNull();
    expect(window.localStorage.getItem('clutter.spaces.v1')).toBe(before);
  });

  it('keeps the startup error when the native permission check fails', async () => {
    const root = '/Users/me/Broken';
    seed([root], root);
    const before = window.localStorage.getItem('clutter.spaces.v1');
    tauri.invoke.mockImplementation((command: string) => {
      if (command === 'documents_permission_status') throw new Error('Permission check failed');
    });

    render(<ToastProvider><AppShell /></ToastProvider>);

    expect(await screen.findByText('scan failed')).toBeInTheDocument();
    expect(tauri.invoke).toHaveBeenCalledWith('documents_permission_status', { path: root });
    expect(tauri.invoke).not.toHaveBeenCalledWith('show_documents_permission_alert');
    expect(window.localStorage.getItem('clutter.spaces.v1')).toBe(before);
  });

  it('shows the Welcome dialog, opens nothing and leaves the registry untouched when the configured folder is missing', async () => {
    seed(['/Missing'], '/Missing');
    const before = window.localStorage.getItem('clutter.spaces.v1');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByText('Let’s create a space')).toBeInTheDocument();
    expect(document.querySelector('.startup-frame')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    // A missing folder must never be re-created by bootstrap or anything else on the way.
    expect(bootstrap).not.toHaveBeenCalled();
    expect(tauri.createFolder).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('clutter.spaces.v1')).toBe(before);
  });

  it('shows the Welcome dialog, registry untouched, when the folder vanishes between the probe and bootstrap', async () => {
    seed(['/Raced'], '/Raced');
    bootstrap.mockImplementation(async (root: string) => {
      events.push(`bootstrap:${root}`);
      throw new VaultRootMissingError(root);
    });
    const before = window.localStorage.getItem('clutter.spaces.v1');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByText('Let’s create a space')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(window.localStorage.getItem('clutter.spaces.v1')).toBe(before);
  });

  describe('a missing active Space at startup falls back to the next available registered Space', () => {
    const REGISTRY = (s: string) =>
      JSON.parse(SAVED() ?? s) as { paths: string[]; activePath: string };

    it('opens the next available Space, persisting it only once it has opened, and keeps the missing entry', async () => {
      seed(['/Users/me/Gone', '/Users/me/B'], '/Users/me/Gone');
      probeOverrides.set('/Users/me/Gone', 'missing');
      const gate = deferred<void>();
      gates.set('/Users/me/B', gate);
      const before = SAVED();
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Users/me/B', expect.anything())
      );
      // Still opening: the opening frame, no Welcome dialog, and nothing persisted yet.
      expect(screen.getByRole('progressbar', { name: OPENING })).toBeInTheDocument();
      expect(screen.queryByText(WELCOME)).toBeNull();
      expect(SAVED()).toBe(before);

      await act(async () => gate.resolve());
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/B'
      );
      expect(REGISTRY('').activePath).toBe('/Users/me/B');
      expect(REGISTRY('').paths).toEqual(['/Users/me/Gone', '/Users/me/B']);
      // The missing folder is never opened or created.
      expect(bootstrap).not.toHaveBeenCalledWith(
        '/Users/me/Gone',
        expect.anything()
      );
      expect(tauri.createFolder).not.toHaveBeenCalled();
    });

    it('never flashes the Welcome dialog while a replacement is found and opened', async () => {
      seed(
        ['/Users/me/Gone', '/Users/me/Broken', '/Users/me/B'],
        '/Users/me/Gone'
      );
      probeOverrides.set('/Users/me/Gone', 'missing');
      let welcomeShown = false;
      const observer = new MutationObserver(() => {
        if (document.body.textContent?.includes(WELCOME)) welcomeShown = true;
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/B'
      );
      observer.disconnect();
      expect(welcomeShown).toBe(false);
    });

    it('shows the Welcome dialog, registry untouched, when no other registered Space is valid', async () => {
      seed(['/Users/me/Gone', '/Users/me/AlsoGone'], '/Users/me/Gone');
      probeOverrides.set('/Users/me/Gone', 'missing');
      probeOverrides.set('/Users/me/AlsoGone', 'missing');
      const before = SAVED();
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(bootstrap).not.toHaveBeenCalled();
      expect(SAVED()).toBe(before);
    });

    it('takes the next Space in registry order after the lost one — not the first or an alphabetical one', async () => {
      seed(
        ['/Users/me/A', '/Users/me/Gone', '/Users/me/Z', '/Users/me/C'],
        '/Users/me/Gone'
      );
      probeOverrides.set('/Users/me/Gone', 'missing');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Z'
      );
    });

    it('wraps around to the start of the registry when the lost Space is last', async () => {
      seed(['/Users/me/A', '/Users/me/B', '/Users/me/Gone'], '/Users/me/Gone');
      probeOverrides.set('/Users/me/Gone', 'missing');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/A'
      );
    });

    it('skips a candidate that is missing or inaccessible', async () => {
      seed(
        [
          '/Users/me/Gone',
          '/Users/me/AlsoGone',
          '/Users/me/Denied',
          '/Users/me/B',
        ],
        '/Users/me/Gone'
      );
      probeOverrides.set('/Users/me/Gone', 'missing');
      probeOverrides.set('/Users/me/AlsoGone', 'missing');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/B'
      );
      expect(bootstrap).not.toHaveBeenCalledWith(
        '/Users/me/AlsoGone',
        expect.anything()
      );
      expect(bootstrap).not.toHaveBeenCalledWith(
        '/Users/me/Denied',
        expect.anything()
      );
    });

    it('tries the next candidate when a replacement fails to open, persisting only the one that opens', async () => {
      seed(
        ['/Users/me/Gone', '/Users/me/Broken', '/Users/me/B'],
        '/Users/me/Gone'
      );
      probeOverrides.set('/Users/me/Gone', 'missing');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/B'
      );
      expect(bootstrap).toHaveBeenCalledWith(
        '/Users/me/Broken',
        expect.anything()
      );
      expect(REGISTRY('').activePath).toBe('/Users/me/B');
      expect(REGISTRY('').paths).toEqual([
        '/Users/me/Gone',
        '/Users/me/Broken',
        '/Users/me/B',
      ]);
    });

    it('shows the Welcome dialog, registry untouched, when every replacement fails to open', async () => {
      seed(['/Users/me/Gone', '/Users/me/Broken'], '/Users/me/Gone');
      probeOverrides.set('/Users/me/Gone', 'missing');
      const before = SAVED();
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(bootstrap).toHaveBeenCalledWith(
        '/Users/me/Broken',
        expect.anything()
      );
      expect(screen.queryByTestId('open-root')).toBeNull();
      expect(SAVED()).toBe(before);
    });

    it('keeps the missing path when, with no fallback, the user explicitly opens another Space', async () => {
      seed(['/Missing'], '/Missing');
      tauri.openDialog.mockResolvedValue('/Users/me/Notes');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Notes'
      );
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Missing', '/Users/me/Notes'],
        activePath: '/Users/me/Notes',
      });
    });
  });

  it('keeps the existing error, not the Welcome dialog, when the configured folder exists but access is denied', async () => {
    seed(['/Denied'], '/Denied');
    bootstrap.mockImplementation(async () => {
      throw new Error('Permission denied (os error 13)');
    });
    const before = window.localStorage.getItem('clutter.spaces.v1');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(
      await screen.findByText('Permission denied (os error 13)')
    ).toBeInTheDocument();
    expect(screen.queryByText('Let’s create a space')).toBeNull();
    expect(window.localStorage.getItem('clutter.spaces.v1')).toBe(before);
  });
});

const WELCOME = 'Let’s create a space';
const SAVED = () => window.localStorage.getItem('clutter.spaces.v1');

async function click(text: string) {
  await act(async () => screen.getByText(text).click());
}

// The read-only Location field's value: `<parent>/<name>`.
const locationValue = () =>
  (document.getElementById('space-details-location') as HTMLInputElement).value;

// Lets a started action (a picker choice, an open that fails) run to its end.
async function settle() {
  for (let i = 0; i < 8; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

// After "Select a folder" the Welcome screen stays up while the folder opens (or after it fails to): an existing
// folder has nothing to configure, so there is no settings step to go through.
function expectWelcomeStillShown() {
  expect(screen.getByText(WELCOME)).toBeInTheDocument();
  expect(document.getElementById('space-details-name')).toBeNull();
}

async function typeName(name: string) {
  fireEvent.change(
    document.getElementById('space-details-name') as HTMLInputElement,
    {
      target: { value: name },
    }
  );
}

describe('AppShell: Welcome dialog actions', () => {
  beforeEach(() => {
    tauri.isTauri = true;
  });

  describe('Select a folder', () => {
    it('opens the chosen folder, persists it only once it has opened, then closes the dialog', async () => {
      tauri.openDialog.mockResolvedValue('/Users/me/Notes');
      const gate = deferred<void>();
      gates.set('/Users/me/Notes', gate);
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Notes',
          expect.anything()
        )
      );

      // Still opening: dialog up, nothing remembered yet, no "Opening Clutter…" frame.
      expectWelcomeStillShown();
      expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
      expect(SAVED()).toBeNull();

      await act(async () => gate.resolve());
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Notes'
      );
      expect(screen.queryByText(WELCOME)).toBeNull();
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/Notes'],
        activePath: '/Users/me/Notes',
      });
      expect(tauri.createFolder).not.toHaveBeenCalled();
      // Asked for a recursive scope grant, so the folder's contents are readable.
      expect(tauri.openDialog).toHaveBeenCalledWith(
        expect.objectContaining({ directory: true, recursive: true })
      );
    });

    it('does nothing when the picker is cancelled', async () => {
      tauri.openDialog.mockResolvedValue(null);
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');

      expect(bootstrap).not.toHaveBeenCalled();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByText(WELCOME)).toBeInTheDocument();
      expect(SAVED()).toBeNull();
    });

    it.each([
      ['inside Documents', '/Users/me/Documents/Notes'],
      ['elsewhere inside the home directory', '/Users/me/Projects/notes'],
      [
        'outside the home directory (an external drive)',
        '/Volumes/Drive/Vault',
      ],
      ['outside the home directory (another location)', '/opt/shared/vault'],
    ])(
      'opens a folder %s, with its path unchanged, and persists it only after it opens',
      async (_name, picked) => {
        tauri.openDialog.mockResolvedValue(picked);
        const gate = deferred<void>();
        gates.set(picked, gate);
        render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
        await screen.findByText(WELCOME);

        await click('Select a folder');
        await waitFor(() =>
          expect(bootstrap).toHaveBeenCalledWith(picked, expect.anything())
        );
        expect(SAVED()).toBeNull();

        await act(async () => gate.resolve());
        expect(await screen.findByTestId('open-root')).toHaveTextContent(
          picked
        );
        expect(JSON.parse(SAVED()!)).toEqual({
          paths: [picked],
          activePath: picked,
        });
      }
    );

    it.each([
      ['the home folder itself', '/Users/me'],
      ['a folder containing it', '/Users'],
      ['the disk root', '/'],
    ])(
      'refuses %s — too broad to scan and write into',
      async (_name, picked) => {
        tauri.openDialog.mockResolvedValue(picked);
        render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
        await screen.findByText(WELCOME);

        await click('Select a folder');
        await settle();

        // Refused outright: nothing is opened or saved and the Welcome screen stays. (It shows no message for a
        // failure yet — that waits for the app-wide toast.)
        expect(bootstrap).not.toHaveBeenCalled();
        expect(SAVED()).toBeNull();
        expectWelcomeStillShown();
      }
    );

    it('a refused folder is explained inline on the Welcome screen, once, and the user can choose another', async () => {
      tauri.openDialog.mockResolvedValue('/Users/me');
      render(
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await settle();

      const messages = await screen.findAllByText(/Choose a more specific folder/);
      expect(messages).toHaveLength(1); // not also a toast
      expect(messages[0]).toHaveAttribute('role', 'alert');
      expect(messages[0]!.closest('.welcome-screen')).not.toBeNull();
      expectWelcomeStillShown();
      expect(screen.getByText('Select a folder')).toBeInTheDocument();
    });

    describe('the volume the folder is on', () => {
      it('a folder on APFS is checked by its path and opened as before', async () => {
        const picked = '/Users/me/Notes';
        tauri.openDialog.mockResolvedValue(picked);
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);

        await click('Select a folder');
        await waitFor(() => expect(bootstrap).toHaveBeenCalledWith(picked, expect.anything()));

        expect(tauri.checkFilesystem).toHaveBeenCalledWith(picked);
      });

      it.each([
        ['exfat', /Choose a folder on an APFS drive/],
        ['msdos', /Choose a folder on an APFS drive/],
        ['hfs', /Choose a folder on an APFS drive/],
        ['smbfs', /Choose a folder on an APFS drive/],
        ['somethingnew', /Choose a folder on an APFS drive/],
      ])(
        'a folder on a %s volume is refused when it is chosen: explained inline on the Welcome screen, nothing opened, saved or remembered',
        async (filesystem, message) => {
          tauri.openDialog.mockResolvedValue('/Volumes/Stick/Notes');
          tauri.checkFilesystem.mockResolvedValue({ status: 'unsupported', filesystem });
          render(
            <ToastProvider>
              <AppShell />
            </ToastProvider>
          );
          await screen.findByText(WELCOME);

          await click('Select a folder');
          await settle();

          const messages = await screen.findAllByText(message);
          expect(messages).toHaveLength(1); // not also a toast
          expect(messages[0]).toHaveAttribute('role', 'alert');
          expect(messages[0]!.closest('.welcome-screen')).not.toBeNull();
          expect(bootstrap).not.toHaveBeenCalled();
          expect(SAVED()).toBeNull();
          // No access is kept for a folder that was refused.
          expect(tauri.invoke).not.toHaveBeenCalledWith('remember_space_access', expect.anything());
          expectWelcomeStillShown();
          expect(screen.getByText('Select a folder')).toBeInTheDocument();
        }
      );

      it.each([
        ['the check fails', () => tauri.checkFilesystem.mockRejectedValue('the folder\u2019s volume type cannot be read: Input/output error (os error 5)')],
        ['the check gives no answer', () => tauri.checkFilesystem.mockResolvedValue(undefined)],
        ['the check gives an answer that is not understood', () => tauri.checkFilesystem.mockResolvedValue({ status: 'maybe' })],
      ])('a folder that cannot be classified is refused, never assumed to be safe, when %s', async (_name, arrange) => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        tauri.openDialog.mockResolvedValue('/Volumes/Stick/Notes');
        arrange();
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);

        await click('Select a folder');
        await settle();

        const messages = await screen.findAllByText(/Couldn’t open your space/);
        expect(messages).toHaveLength(1);
        expect(messages[0]).toHaveAttribute('role', 'alert');
        expect(bootstrap).not.toHaveBeenCalled();
        expect(SAVED()).toBeNull();
        expect(tauri.invoke).not.toHaveBeenCalledWith('remember_space_access', expect.anything());
        expectWelcomeStillShown();
      });

      it('the other refusals still come first: a too-broad folder is never classified', async () => {
        tauri.openDialog.mockResolvedValue('/Users/me');
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);

        await click('Select a folder');
        await settle();

        await screen.findAllByText(/Choose a more specific folder/);
        expect(tauri.checkFilesystem).not.toHaveBeenCalled();
      });
    });

    it('a folder outside the home directory that cannot be accessed is refused, opening nothing and saving nothing', async () => {
      tauri.openDialog.mockResolvedValue('/Volumes/Drive/Denied');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await settle();

      expect(bootstrap).not.toHaveBeenCalled();
      expect(SAVED()).toBeNull();
      expectWelcomeStillShown();
    });

    it('does not persist an outside-home folder that fails to open', async () => {
      tauri.openDialog.mockResolvedValue('/Volumes/Drive/Broken');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Volumes/Drive/Broken', expect.anything())
      );
      await settle();

      expect(SAVED()).toBeNull();
      expectWelcomeStillShown();
    });

    it('reopens a folder chosen outside the home directory after the app restarts', async () => {
      tauri.openDialog.mockResolvedValue('/Volumes/Drive/Vault');
      const first = render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Select a folder');
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Volumes/Drive/Vault'
      );
      first.unmount();
      bootstrap.mockClear();

      // A fresh launch: no picker, no Welcome — the saved path is restored and opened as is.
      tauri.openDialog.mockReset();
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Volumes/Drive/Vault'
      );
      expect(bootstrap).toHaveBeenCalledWith(
        '/Volumes/Drive/Vault',
        expect.anything()
      );
      expect(tauri.openDialog).not.toHaveBeenCalled();
      expect(screen.queryByText(WELCOME)).toBeNull();
    });

    it('keeps the dialog when the folder is inaccessible', async () => {
      tauri.openDialog.mockResolvedValue('/Users/me/Denied');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await settle();

      expect(bootstrap).not.toHaveBeenCalled();
      expectWelcomeStillShown();
    });

    it('keeps the dialog and leaves the registry untouched when opening fails', async () => {
      tauri.openDialog.mockResolvedValue('/Users/me/Broken');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Users/me/Broken', expect.anything())
      );
      await settle();

      expectWelcomeStillShown();
      expect(SAVED()).toBeNull();
      expect(
        screen.queryByText('scan failed', {
          selector: '.startup-frame__message',
        })
      ).toBeNull();
    });

    it('puts a previously stored (missing) configuration back when the new choice fails', async () => {
      seed(['/Users/me/Gone'], '/Users/me/Gone');
      probeOverrides.set('/Users/me/Gone', 'missing');
      tauri.openDialog.mockResolvedValue('/Users/me/Broken');
      const before = SAVED();
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);

      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Users/me/Broken', expect.anything())
      );
      await settle();

      expect(SAVED()).toBe(before);
      expectWelcomeStillShown();
      // Still the missing-folder state, not an error screen: choosing again works.
      tauri.openDialog.mockResolvedValue('/Users/me/Notes');
      await click('Select a folder');
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Notes'
      );
    });
  });

  describe('Create a new space', () => {
    it('swaps WelcomeScreen for SpaceDetails and back, each in its own dialog, never more than one overlay at a time', async () => {
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      const overlay = document.querySelector('.overlay');

      await click('Create a new space');
      expect(await screen.findByText('Space name')).toBeInTheDocument();
      expect(screen.queryByText(WELCOME)).toBeNull();
      // Each screen is its own (keyed) Dialog, so its appear animation plays on every swap.
      expect(document.querySelector('.overlay')).not.toBe(overlay);
      expect(document.querySelectorAll('.overlay')).toHaveLength(1);
      // Location is under the user's own Documents folder.
      expect(locationValue()).toBe('Documents/');

      await click('Go back');
      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(document.querySelectorAll('.overlay')).toHaveLength(1);
    });

    it('creates ~/Documents/<name> non-recursively, opens it, and persists only after it opened', async () => {
      const gate = deferred<void>();
      gates.set('/Users/me/Documents/Personal', gate);
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');

      await typeName('  Personal ');
      expect(locationValue()).toBe('Documents/Personal');
      await click('Create');

      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Documents/Personal',
          expect.anything()
        )
      );
      expect(tauri.createFolder).toHaveBeenCalledTimes(1);
      expect(tauri.createFolder).toHaveBeenCalledWith('Personal');
      // The created path reaches the opening flow unchanged — never the home folder or Documents.
      expect(bootstrap.mock.calls.map(([root]) => root)).toEqual([
        '/Users/me/Documents/Personal',
      ]);
      expect(SAVED()).toBeNull();
      expect(screen.getByText('Space name')).toBeInTheDocument();

      await act(async () => gate.resolve());
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Documents/Personal'
      );
      expect(screen.queryByText('Space name')).toBeNull();
      expect(JSON.parse(SAVED()!).activePath).toBe(
        '/Users/me/Documents/Personal'
      );
      expect(JSON.parse(SAVED()!).paths).toEqual([
        '/Users/me/Documents/Personal',
      ]);
    });

    describe('first-run welcome content (ADR-067): the space is not shown until it is installed and verified', () => {
      async function startCreate(name: string) {
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);
        await click('Create a new space');
        await screen.findByText('Space name');
        await typeName(name);
        await click('Create');
      }

      it('keeps the Welcome dialog up with Create disabled while the content installs, then opens and remembers the space', async () => {
        const install = deferred<{ status: 'installed' }>();
        bootstrap.mockImplementation(async (root: string) => {
          const app = makeApp(root);
          app.welcomeContentService.install = vi.fn(() => install.promise);
          app.welcomeContentService.verifyInstall = vi.fn(async () => ({ ok: true, checked: 25 }));

          return app;
        });

        await startCreate('Personal');
        await waitFor(() => expect(created[0]?.welcomeContentService.install).toHaveBeenCalledTimes(1));

        // Installing: nothing of the space is visible or remembered, and Create cannot be pressed again.
        expect(screen.queryByTestId('open-root')).toBeNull();
        expect(SAVED()).toBeNull();
        expect(screen.getByText('Space name')).toBeInTheDocument();
        const create = screen.getByRole('button', { name: 'Creating…' });
        expect(create).toBeDisabled();
        await click('Creating…');
        expect(created[0]?.welcomeContentService.install).toHaveBeenCalledTimes(1);
        expect(tauri.createFolder).toHaveBeenCalledTimes(1);

        await act(async () => install.resolve({ status: 'installed' }));

        expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/Documents/Personal');
        expect(JSON.parse(SAVED()!).activePath).toBe('/Users/me/Documents/Personal');
        expect(created[0]?.welcomeContentService.markShown).toHaveBeenCalledTimes(1);
      });

      it('a failed install never opens or remembers the space, shows why in the dialog, and Create retries the same folder', async () => {
        let attempt = 0;
        bootstrap.mockImplementation(async (root: string) => {
          const app = makeApp(root);
          attempt += 1;
          if (attempt === 1) {
            app.welcomeContentService.install = vi.fn(async () => ({ status: 'failed', retry: 'scheduled' }));
          } else {
            // The retry: the folder already holds the first attempt's content, so a fresh install refuses and the ledger resumes.
            app.welcomeContentService.resumeIfNeeded = vi.fn(async () => ({ status: 'installed' }));
            app.welcomeContentService.verifyInstall = vi.fn(async () => ({ ok: true, checked: 25 }));
          }

          return app;
        });

        await startCreate('Personal');

        expect(
          await screen.findByText('Couldn’t add the welcome notes')
        ).toBeInTheDocument();
        expect(screen.queryByTestId('open-root')).toBeNull();
        expect(SAVED()).toBeNull();
        // The partly populated space's Application was discarded, never shown.
        expect(created[0]?.close).toHaveBeenCalled();
        expect(screen.getByText('Space name')).toBeInTheDocument();

        await click('Create');

        expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/Documents/Personal');
        // The same folder: no second create, no second space.
        expect(tauri.createFolder).toHaveBeenCalledTimes(1);
        expect(JSON.parse(SAVED()!).paths).toEqual(['/Users/me/Documents/Personal']);
      });

      it('selecting a folder in the Welcome Screen asks for the install too (an empty one is populated, any other is left to the service) and opens it', async () => {
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);
        tauri.openDialog.mockResolvedValue('/Users/me/Existing');
        await click('Select a folder');

        expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/Existing');
        expect(created[0]?.welcomeContentService.install).toHaveBeenCalledTimes(1);
        expect(created[0]?.welcomeContentService.markShown).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('clutter.welcomeContent')).toBeNull();
      });

      it('a second Welcome Screen open, after every Space was removed, asks for the install again: no once-per-install record', async () => {
        localStorage.setItem('clutter.welcomeContent', JSON.stringify({ version: 1, state: 'done' }));
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);
        await click('Create a new space');
        await screen.findByText('Space name');
        await typeName('Again');
        await click('Create');

        expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/Documents/Again');
        expect(created[0]?.welcomeContentService.install).toHaveBeenCalledTimes(1);
      });

      it('a Space opened outside the Welcome Screen never installs, resumes or verifies anything', async () => {
        localStorage.setItem('clutter.spaces.v1', JSON.stringify({ paths: ['/Users/me/Documents/Personal'], activePath: '/Users/me/Documents/Personal' }));
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );

        expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/Documents/Personal');
        const service = created[0]!.welcomeContentService;
        for (const method of ['install', 'resumeIfNeeded', 'verifyInstall', 'markShown'] as const) {
          expect(service[method], method).not.toHaveBeenCalled();
        }
      });
    });

    it('remembers an emoji avatar chosen while creating the space, once the space has opened', async () => {
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');
      await typeName('Personal');

      await act(async () => screen.getByLabelText('Change avatar').click());
      await act(async () =>
        screen.getAllByLabelText('grinning face')[0]!.click()
      );
      await click('Create');

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Documents/Personal'
      );
      // The avatar is written into the Space itself, not into the app-level registry.
      expect(profileFiles.get('/Users/me/Documents/Personal')?.avatar).toEqual({
        type: 'emoji',
        emoji: '😀',
      });
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/Documents/Personal'],
        activePath: '/Users/me/Documents/Personal',
      });
    });

    it('hands an uploaded image to the opened Space, which stores a Space-relative reference to its own copy', async () => {
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');
      await typeName('Vault');

      tauri.openDialog.mockResolvedValueOnce('/Users/me/Pictures/logo.png');
      await act(async () => screen.getByLabelText('Change avatar').click());
      await click('Image');
      await click('Upload');
      await click('Create');

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Documents/Vault'
      );
      expect(created.at(-1)!.applySpaceProfile).toHaveBeenCalledWith({
        avatar: { type: 'image', sourcePath: '/Users/me/Pictures/logo.png' },
      });
      expect(profileFiles.get('/Users/me/Documents/Vault')?.avatar).toEqual({
        type: 'image',
        src: 'Assets/logo.png',
      });
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/Documents/Vault'],
        activePath: '/Users/me/Documents/Vault',
      });
    });

    it('does not remember the avatar of a space that failed to open', async () => {
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');
      await typeName('Broken');
      await act(async () => screen.getByLabelText('Change avatar').click());
      await act(async () =>
        screen.getAllByLabelText('grinning face')[0]!.click()
      );
      await click('Create');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Users/me/Documents/Broken', expect.anything())
      );
      await settle();

      expect(SAVED()).toBeNull();
      expect(profileFiles.get('/Users/me/Documents/Broken')?.avatar).toBeUndefined();
    });

    it.each(['', '   ', '..', '.', '../evil', 'a/b', '/etc', 'a:b'])(
      'rejects the name %j without creating anything',
      async (name) => {
        render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
        await screen.findByText(WELCOME);
        await click('Create a new space');
        await screen.findByText('Space name');

        await typeName(name);
        await click('Create');
        await settle();

        // Refused: nothing is created or opened, and the screen stays for another name.
        expect(tauri.createFolder).not.toHaveBeenCalled();
        expect(bootstrap).not.toHaveBeenCalled();
        expect(SAVED()).toBeNull();
        expect(screen.getByText('Space name')).toBeInTheDocument();
      }
    );

    it('never adopts or overwrites an existing folder: stays put and lets the user pick another name', async () => {
      tauri.createFolder.mockRejectedValueOnce('File exists (os error 17)');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');

      await typeName('Personal');
      await click('Create');
      await settle();

      expect(tauri.createFolder).toHaveBeenCalledTimes(1);
      expect(bootstrap).not.toHaveBeenCalled();
      expect(SAVED()).toBeNull();
      expect(screen.getByText('Space name')).toBeInTheDocument();

      // Another name goes through.
      await typeName('Work');
      await click('Create');
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Documents/Work'
      );
    });

    describe('the Documents panel: Create, then a choice in the system folder panel', () => {
      /** The first Create in the sandbox: the backend says Documents is not authorized, and the panel answers `result`. */
      async function createAnswering(result: unknown) {
        tauri.createFolder.mockRejectedValueOnce('documentsAccessNeeded');
        tauri.invoke.mockImplementation(async (command: string) => (command === 'request_documents_access' ? result : undefined));
        render(
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        );
        await screen.findByText(WELCOME);
        await click('Create a new space');
        await screen.findByText('Space name');
        await typeName('Typed name');
        await click('Create');
        await settle();
      }

      it.each([
        ['another folder', '/Users/me/Notes'],
        ['a subfolder of Documents', '/Users/me/Documents/Notes'],
        ['a folder on another drive', '/Volumes/Drive/notes'],
      ])('%s is opened as the Space itself: checked and remembered like Select a folder, nothing created, the typed name unused', async (_name, chosen) => {
        await createAnswering({ status: 'otherFolder', path: chosen });

        await waitFor(() => expect(bootstrap).toHaveBeenCalledWith(chosen, expect.anything()));
        expect(bootstrap.mock.calls.map(([root]) => root)).toEqual([chosen]);
        expect(tauri.checkFilesystem).toHaveBeenCalledWith(chosen);
        expect(tauri.invoke).toHaveBeenCalledWith('remember_space_access', { path: chosen });
        // The backend was asked to create the typed name once, before the panel, and never again.
        expect(tauri.createFolder).toHaveBeenCalledTimes(1);
        expect(JSON.parse(SAVED()!).activePath).toBe(chosen);
        expect(JSON.parse(SAVED()!).paths).toEqual([chosen]);
      });

      it('a chosen folder that Clutter cannot save to is refused by the usual Open Space check, not by a Documents message', async () => {
        tauri.checkFilesystem.mockResolvedValue({ status: 'unsupported', filesystem: 'exfat' });
        await createAnswering({ status: 'otherFolder', path: '/Volumes/Stick/Notes' });

        expect(await screen.findByText(/Choose a folder on an APFS drive/)).toHaveAttribute('role', 'alert');
        expect(screen.queryByText(/access to Documents/)).toBeNull();
        expect(bootstrap).not.toHaveBeenCalled();
        expect(SAVED()).toBeNull();
        expect(tauri.invoke).not.toHaveBeenCalledWith('remember_space_access', expect.anything());
        expect(screen.getByText('Space name')).toBeInTheDocument();
      });

      it('cancelling the panel opens nothing, creates nothing and shows nothing; the Create screen stays', async () => {
        await createAnswering({ status: 'cancelled' });

        expect(bootstrap).not.toHaveBeenCalled();
        expect(SAVED()).toBeNull();
        expect(tauri.createFolder).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(tauri.invoke).not.toHaveBeenCalledWith('remember_space_access', expect.anything());
        expect(screen.getByText('Space name')).toBeInTheDocument();
      });
    });

    it('keeps the dialog when the directory cannot be created', async () => {
      tauri.createFolder.mockRejectedValueOnce('Permission denied (os error 13)');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');

      await typeName('Personal');
      await click('Create');
      await settle();

      expect(tauri.createFolder).toHaveBeenCalledTimes(1);
      expect(bootstrap).not.toHaveBeenCalled();
      expect(screen.getByText('Space name')).toBeInTheDocument();
      expect(SAVED()).toBeNull();
    });

    it('keeps the created folder when opening fails, and a retry opens it without creating it again', async () => {
      let failOpen = true;
      bootstrap.mockImplementation(async (root: string) => {
        events.push(`bootstrap:${root}`);
        if (failOpen) throw new Error('scan failed');
        return makeApp(root);
      });
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText(WELCOME);
      await click('Create a new space');
      await screen.findByText('Space name');
      await typeName('Personal');

      await click('Create');
      await waitFor(() => expect(bootstrap).toHaveBeenCalledTimes(1));
      await settle();
      // The folder it tried to open is the one just created, and nothing wrong was made active.
      expect(bootstrap.mock.calls.map(([root]) => root)).toEqual([
        '/Users/me/Documents/Personal',
      ]);
      expect(tauri.createFolder).toHaveBeenCalledTimes(1);
      expect(SAVED()).toBeNull();
      expect(screen.getByText('Space name')).toBeInTheDocument();

      failOpen = false;
      await click('Create');

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Documents/Personal'
      );
      expect(tauri.createFolder).toHaveBeenCalledTimes(1);
      expect(JSON.parse(SAVED()!).activePath).toBe(
        '/Users/me/Documents/Personal'
      );
    });
  });
});

/** What the real Application does on a confirmed loss: tell every subscriber. */
async function loseVault(app: FakeApplication) {
  await act(async () =>
    [...app.lostListeners].forEach((listener) => listener())
  );
}

describe('AppShell: the open vault disappears while the app is running', () => {
  beforeEach(() => {
    tauri.isTauri = true;
  });

  /** A registry of A (active) and B, with B already gone — so a loss of A has nowhere valid to fall back to. */
  async function openWithNoFallback() {
    seed(['/Users/me/A', '/Users/me/B'], '/Users/me/A');
    probeOverrides.set('/Users/me/B', 'missing');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
    return created[0]!;
  }

  describe('with no other valid Space', () => {
    it('swaps the workspace and space selector for the Welcome dialog, without a restart', async () => {
      const app = await openWithNoFallback();
      expect(screen.getByText('switch-other')).toBeInTheDocument();

      await loseVault(app);

      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(screen.queryByTestId('open-root')).toBeNull();
      expect(screen.queryByText('switch-other')).toBeNull();
      expect(document.querySelector('.startup-frame')).not.toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('runs the animated Welcome background only while the Welcome dialog is up: never behind a workspace, kept while a space opens, gone once it is open, back when Welcome returns', async () => {
      const app = await openWithNoFallback();
      expect(document.querySelector('.gradient-grainy')).toBeNull(); // a workspace is open

      await loseVault(app);
      await screen.findByText(WELCOME);
      expect(document.querySelectorAll('.gradient-grainy')).toHaveLength(1); // Welcome is back

      const gate = deferred<void>();
      gates.set('/Users/me/Notes', gate);
      tauri.openDialog.mockResolvedValue('/Users/me/Notes');
      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Notes',
          expect.anything()
        )
      );
      // Still opening: the Welcome dialog (and its background) stays up, once.
      expect(document.querySelectorAll('.gradient-grainy')).toHaveLength(1);

      await act(async () => gate.resolve());
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Users/me/Notes'
        )
      );
      expect(document.querySelector('.gradient-grainy')).toBeNull();
      expect(document.querySelector('.startup-frame')).toBeNull();
    });

    it('discards the Application and keeps the registry — missing paths included', async () => {
      const app = await openWithNoFallback();
      const before = SAVED();
      const bootstraps = bootstrap.mock.calls.length;

      await loseVault(app);
      await screen.findByText(WELCOME);

      expect(app.close).toHaveBeenCalledTimes(1);
      expect(SAVED()).toBe(before);
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/A', '/Users/me/B'],
        activePath: '/Users/me/A',
      });
      expect(bootstrap.mock.calls.length).toBe(bootstraps);
      expect(tauri.createFolder).not.toHaveBeenCalled();
    });

    it('lets the user open another vault afterwards, persisting only once it has opened', async () => {
      const app = await openWithNoFallback();
      await loseVault(app);
      await screen.findByText(WELCOME);
      const gate = deferred<void>();
      gates.set('/Users/me/Notes', gate);
      tauri.openDialog.mockResolvedValue('/Users/me/Notes');

      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Notes',
          expect.anything()
        )
      );
      expect(JSON.parse(SAVED()!).activePath).toBe('/Users/me/A');
      expectWelcomeStillShown();

      await act(async () => gate.resolve());
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Notes'
      );
      expect(screen.queryByText(WELCOME)).toBeNull();
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/A', '/Users/me/B', '/Users/me/Notes'],
        activePath: '/Users/me/Notes',
      });
    });

    it('keeps the dialog and the registry when the replacement vault fails to open', async () => {
      const app = await openWithNoFallback();
      await loseVault(app);
      await screen.findByText(WELCOME);
      const before = SAVED();
      tauri.openDialog.mockResolvedValue('/Users/me/Broken');

      await click('Select a folder');
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Users/me/Broken', expect.anything())
      );
      await settle();

      expectWelcomeStillShown();
      expect(SAVED()).toBe(before);
    });

    it('can recreate the very same folder through "Create a new space" and reopen it', async () => {
      seed(['/Users/me/Documents/Personal'], '/Users/me/Documents/Personal');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      const app = (await screen.findByTestId('open-root')) && created[0]!;
      await loseVault(app);
      await screen.findByText(WELCOME);

      await click('Create a new space');
      await screen.findByText('Space name');
      await typeName('Personal');
      await click('Create');

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/Documents/Personal'
      );
      expect(tauri.createFolder).toHaveBeenCalledTimes(1);
      expect(JSON.parse(SAVED()!).paths).toEqual([
        '/Users/me/Documents/Personal',
      ]);
    });
  });

  describe('with another valid Space', () => {
    async function openA(paths: string[]) {
      seed(paths, '/Users/me/A');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByTestId('open-root');
      return created[0]!;
    }

    it('opens the next available Space in registry order, persisting it only after it has opened', async () => {
      const app = await openA(['/Users/me/A', '/Users/me/B', '/Users/me/C']);
      probeOverrides.set('/Users/me/A', 'missing');
      const gate = deferred<void>();
      gates.set('/Users/me/B', gate);
      const before = SAVED();

      await loseVault(app);
      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith('/Users/me/B', expect.anything())
      );

      // Mid-switch: the opening frame (not the Welcome dialog, not the lost workspace); nothing persisted yet.
      expect(screen.getByRole('progressbar', { name: OPENING })).toBeInTheDocument();
      expect(screen.queryByText(WELCOME)).toBeNull();
      expect(screen.queryByTestId('open-root')).toBeNull();
      expect(SAVED()).toBe(before);
      expect(app.close).toHaveBeenCalledTimes(1);

      await act(async () => gate.resolve());
      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/B'
      );
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/A', '/Users/me/B', '/Users/me/C'],
        activePath: '/Users/me/B',
      });
      // The lost folder is neither reopened nor recreated, and stays in the selector, marked missing.
      expect(
        bootstrap.mock.calls.filter(([root]) => root === '/Users/me/A')
      ).toHaveLength(1); // only the original open
      expect(tauri.createFolder).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          Array.from(
            screen.getByTestId('space-selector').querySelectorAll('li')
          ).map((li) => li.getAttribute('data-path'))
        ).toEqual(['/Users/me/A', '/Users/me/B', '/Users/me/C'])
      );
    });

    it('moves on to the next candidate when the first one fails to open', async () => {
      const app = await openA([
        '/Users/me/A',
        '/Users/me/Broken',
        '/Users/me/C',
      ]);
      probeOverrides.set('/Users/me/A', 'missing');

      await loseVault(app);

      expect(await screen.findByTestId('open-root')).toHaveTextContent(
        '/Users/me/C'
      );
      expect(JSON.parse(SAVED()!).activePath).toBe('/Users/me/C');
    });

    it('skips a candidate whose folder is missing or inaccessible, and shows Welcome if none is left', async () => {
      const app = await openA([
        '/Users/me/A',
        '/Users/me/Gone',
        '/Users/me/Denied',
      ]);
      probeOverrides.set('/Users/me/A', 'missing');
      probeOverrides.set('/Users/me/Gone', 'missing');
      const before = SAVED();

      await loseVault(app);

      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(SAVED()).toBe(before);
    });

    it('ignores a stale loss callback from an old Application, and stops checking a vault once it is gone', async () => {
      const first = await openA(['/Users/me/A', '/Other']);
      const staleListener = [...first.lostListeners][0]!;

      await act(async () => screen.getByText('switch-other').click());
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
      );
      // The first Application's own callback firing late must not touch the Space now showing.
      await act(async () => staleListener());
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Other');
      expect(screen.queryByText(WELCOME)).toBeNull();

      const second = created.find((app) => app.vault.root === '/Other')!;
      probeOverrides.set('/Users/me/A', 'missing');
      probeOverrides.set('/Other', 'missing');
      await loseVault(second);
      await screen.findByText(WELCOME);
      second.verifyRoot.mockClear();
      await act(async () => window.dispatchEvent(new Event('focus')));
      expect(second.verifyRoot).not.toHaveBeenCalled();
    });
  });

  it('checks the open vault when the window regains focus or becomes visible again', async () => {
    seed(['/Users/me/A'], '/Users/me/A');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
    const app = created[0]!;

    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(app.verifyRoot).toHaveBeenCalledTimes(1);

    await act(async () =>
      document.dispatchEvent(new Event('visibilitychange'))
    );
    expect(app.verifyRoot).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    expect(screen.queryByText(WELCOME)).toBeNull();
  });
});

/**
 * Watches every DOM mutation from now on and remembers whether the Welcome dialog was ever inserted — even for
 * a single commit that a later one removes again, which a check of the final DOM (or of a `waitFor`) cannot see.
 */
function watchForWelcome() {
  let shown = false;
  const inspect = (node: Node) => {
    if (node.textContent?.includes(WELCOME)) shown = true;
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach(inspect);
      if (record.type === 'characterData' && record.target.parentNode)
        inspect(record.target.parentNode);
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return {
    get shown() {
      observer
        .takeRecords()
        .forEach((record) => record.addedNodes.forEach(inspect));
      return shown;
    },
    stop: () => observer.disconnect(),
  };
}

describe('AppShell: an open vault is lost and another registered vault takes over, without Welcome', () => {
  const originalProbe = vi.mocked(probeSpaceFolder).getMockImplementation()!;

  beforeEach(() => {
    tauri.isTauri = true;
    // Real timing: the native folder probe and the vault scan each take a macrotask, which is what lets the
    // shell's state updates land in separate renders (instant mocks hide every race between them).
    vi.mocked(probeSpaceFolder).mockImplementation(async (path: string) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return originalProbe(path);
    });
    // The real `Application.bootstrap` never creates a missing root: it throws, whatever else is true.
    const baseBootstrap = bootstrap.getMockImplementation()!;
    bootstrap.mockImplementation(async (root: string, ...rest: unknown[]) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (probeOverrides.get(root) === 'missing') {
        events.push(`bootstrap:${root}`);
        throw new VaultRootMissingError(root);
      }
      return baseBootstrap(root, ...rest);
    });
  });

  afterEach(async () => {
    // Let the delayed probes and scans of a finished scenario settle while the shell is still mounted, so
    // none of them lands in the next test, then put the instant probe back.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    vi.mocked(probeSpaceFolder).mockImplementation(originalProbe);
  });

  async function openA(paths: string[]) {
    seed(paths, '/Users/me/A');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
    return created[0]!;
  }

  it('never renders the Welcome dialog when the active vault is deleted and the next one opens', async () => {
    const app = await openA(['/Users/me/A', '/Users/me/B']);
    probeOverrides.set('/Users/me/A', 'missing');
    const welcome = watchForWelcome();

    await loseVault(app);

    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/Users/me/B'
    );
    expect(welcome.shown).toBe(false);
    // The lost vault is never opened again, and never recreated.
    expect(
      bootstrap.mock.calls.filter(([root]) => root === '/Users/me/A')
    ).toHaveLength(1);
    expect(tauri.createFolder).not.toHaveBeenCalled();
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A', '/Users/me/B'],
      activePath: '/Users/me/B',
    });
    welcome.stop();
  });

  it('never renders it when the loss is found through window focus (availability refresh and root check together)', async () => {
    const app = await openA(['/Users/me/A', '/Users/me/B', '/Users/me/C']);
    probeOverrides.set('/Users/me/A', 'missing');
    // The real `verifyRoot` reports the loss through the subscription once the root is confirmed gone.
    app.verifyRoot.mockImplementation(async () => {
      [...app.lostListeners].forEach((listener) => listener());
    });
    const welcome = watchForWelcome();

    await act(async () => window.dispatchEvent(new Event('focus')));

    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/Users/me/B'
    );
    await act(async () => {});
    expect(welcome.shown).toBe(false);
    expect(
      bootstrap.mock.calls.filter(([root]) => root === '/Users/me/B')
    ).toHaveLength(1);
    expect(
      created.filter(
        (created) =>
          created.vault.root === '/Users/me/B' &&
          created.open.mock.calls.length > 0
      )
    ).toHaveLength(1);
    welcome.stop();
  });

  it('never renders it while the fallback is still opening, nor between two candidates', async () => {
    const app = await openA([
      '/Users/me/A',
      '/Users/me/Broken',
      '/Users/me/Gone',
      '/Users/me/D',
    ]);
    probeOverrides.set('/Users/me/A', 'missing');
    probeOverrides.set('/Users/me/Gone', 'missing');
    const gate = deferred<void>();
    gates.set('/Users/me/D', gate);
    const welcome = watchForWelcome();

    await loseVault(app);
    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith('/Users/me/D', expect.anything())
    );
    expect(screen.getByRole('progressbar', { name: OPENING })).toBeInTheDocument();
    expect(welcome.shown).toBe(false);

    await act(async () => gate.resolve());
    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/Users/me/D'
    );
    expect(welcome.shown).toBe(false);
    expect(
      bootstrap.mock.calls.filter(([root]) => root === '/Users/me/A')
    ).toHaveLength(1);
    expect(
      bootstrap.mock.calls.filter(([root]) => root === '/Users/me/Gone')
    ).toHaveLength(0);
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: [
        '/Users/me/A',
        '/Users/me/Broken',
        '/Users/me/Gone',
        '/Users/me/D',
      ],
      activePath: '/Users/me/D',
    });
    welcome.stop();
  });

  it('shows Welcome only after every candidate failed, and leaves the registry as stored', async () => {
    const app = await openA([
      '/Users/me/A',
      '/Users/me/Broken',
      '/Users/me/Gone',
    ]);
    probeOverrides.set('/Users/me/A', 'missing');
    probeOverrides.set('/Users/me/Gone', 'missing');
    const before = SAVED();
    const welcome = watchForWelcome();

    await loseVault(app);

    expect(await screen.findByText(WELCOME)).toBeInTheDocument();
    expect(welcome.shown).toBe(true);
    expect(SAVED()).toBe(before);
    expect(tauri.createFolder).not.toHaveBeenCalled();
    welcome.stop();
  });

  it('does not restore the lost vault when a second loss report arrives while the fallback opens', async () => {
    const app = await openA(['/Users/me/A', '/Users/me/B']);
    probeOverrides.set('/Users/me/A', 'missing');
    const gate = deferred<void>();
    gates.set('/Users/me/B', gate);
    const welcome = watchForWelcome();

    await loseVault(app);
    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith('/Users/me/B', expect.anything())
    );
    await loseVault(app);
    await act(async () => window.dispatchEvent(new Event('focus')));
    await act(async () => gate.resolve());

    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/Users/me/B'
    );
    expect(welcome.shown).toBe(false);
    expect(
      bootstrap.mock.calls.filter(([root]) => root === '/Users/me/A')
    ).toHaveLength(1);
    expect(
      bootstrap.mock.calls.filter(([root]) => root === '/Users/me/B')
    ).toHaveLength(1);
    expect(JSON.parse(SAVED()!).activePath).toBe('/Users/me/B');
    welcome.stop();
  });
});

describe('AppShell: the space selector lists only spaces that are available', () => {
  beforeEach(() => {
    tauri.isTauri = true;
  });

  const listed = () =>
    Array.from(screen.getByTestId('space-selector').querySelectorAll('li')).map(
      (li) => li.getAttribute('data-path')
    );
  it('lists every space, confirmed-missing ones included, and keeps them in the saved registry', async () => {
    seed(['/Users/me/A', '/Users/me/Gone', '/Users/me/B'], '/Users/me/A');
    probeOverrides.set('/Users/me/Gone', 'missing');
    const before = SAVED();
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');

    await waitFor(() =>
      expect(listed()).toEqual(['/Users/me/A', '/Users/me/Gone', '/Users/me/B'])
    );
    // Only the confirmed-missing one is flagged (for the avatar's error badge).
    await waitFor(() =>
      expect(
        Array.from(
          screen
            .getByTestId('space-selector')
            .querySelectorAll('li[data-missing="true"]')
        ).map((li) => li.getAttribute('data-path'))
      ).toEqual(['/Users/me/Gone'])
    );
    expect(SAVED()).toBe(before);
    expect(JSON.parse(SAVED()!).paths).toContain('/Users/me/Gone');
    expect(JSON.parse(SAVED()!).activePath).toBe('/Users/me/A');
    // Nothing was activated or created to get there.
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(tauri.createFolder).not.toHaveBeenCalled();
  });

  it('keeps a space that is merely inaccessible (permission/scope) in the list', async () => {
    seed(['/Users/me/A', '/Users/me/Denied'], '/Users/me/A');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');

    await waitFor(() =>
      expect(listed()).toEqual(['/Users/me/A', '/Users/me/Denied'])
    );
  });

  it('keeps a space listed, and saved, when its folder is deleted while the app runs and availability is re-checked', async () => {
    seed(['/Users/me/A', '/Users/me/B'], '/Users/me/A');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
    await waitFor(() =>
      expect(listed()).toEqual(['/Users/me/A', '/Users/me/B'])
    );

    probeOverrides.set('/Users/me/B', 'missing');
    // The stale registry alone is not proof B still exists — until asked, the list is unchanged…
    expect(listed()).toEqual(['/Users/me/A', '/Users/me/B']);
    // …and the selector opening (or the window refocusing) re-checks it.
    await act(async () => screen.getByText('refresh-spaces').click());
    expect(listed()).toEqual(['/Users/me/A', '/Users/me/B']);
    expect(JSON.parse(SAVED()!).paths).toEqual(['/Users/me/A', '/Users/me/B']);

    // Restored later: still just there.
    probeOverrides.delete('/Users/me/B');
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(listed()).toEqual(['/Users/me/A', '/Users/me/B']);
  });

  it('adds a valid space to the selector once it is opened', async () => {
    seed(['/Users/me/A'], '/Users/me/A');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
    expect(listed()).toEqual(['/Users/me/A']);

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
    );

    expect(listed()).toEqual(['/Users/me/A', '/Other']);
  });
});

describe('AppShell: the sidebar "New space" picker', () => {
  beforeEach(() => {
    tauri.isTauri = true;
  });

  async function openA(stored?: object) {
    if (stored)
      window.localStorage.setItem('clutter.spaces.v1', JSON.stringify(stored));
    else seed(['/Users/me/A'], '/Users/me/A');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
  }

  /** Clicks New space and lets the picker resolve with `picked`. */
  async function pickFolder(picked: string | null) {
    tauri.openDialog.mockResolvedValueOnce(picked);
    await act(async () => screen.getByText('add-space').click());
  }

  const nameInput = () =>
    document.getElementById('space-details-name') as HTMLInputElement | null;

  it.each([
    ['the home folder itself', '/Users/me'],
    ['a folder containing it', '/Users'],
    ['the disk root', '/'],
  ])(
    'refuses %s — it is never opened as a vault, and no settings dialog appears',
    async (_name, picked) => {
      await openA();
      const before = SAVED();
      const bootstraps = bootstrap.mock.calls.length;

      await pickFolder(picked);

      expect(
        await screen.findByText(/Choose a more specific folder/)
      ).toBeInTheDocument();
      expect(nameInput()).toBeNull();
      expect(bootstrap.mock.calls.length).toBe(bootstraps);
      expect(SAVED()).toBe(before);
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    }
  );

  it('opens Space Settings for the chosen folder without registering or opening it', async () => {
    await openA();
    const before = SAVED();
    const bootstraps = bootstrap.mock.calls.length;

    await pickFolder('/Users/me/Projects/notes');

    expect(nameInput()).not.toBeNull();
    // Nothing is registered, active, opened, persisted or written to the folder.
    expect(bootstrap.mock.calls.length).toBe(bootstraps);
    expect(SAVED()).toBe(before);
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    expect(
      screen.getAllByTestId('space-selector')[0]!.querySelectorAll('li')
    ).toHaveLength(1);
    expect(tauri.createFolder).not.toHaveBeenCalled();
  });

  it('prefills the folder name and shows the default (initial) avatar when none is saved', async () => {
    await openA();

    await pickFolder('/Users/me/Projects/notes');

    expect(nameInput()).toHaveValue('notes');
    expect(nameInput()).not.toHaveAttribute('readonly');
    expect(
      document.querySelector('.space-details__avatar-picker')
    ).toHaveTextContent('N');
    expect(
      document.querySelector('.space-details__avatar-picker img')
    ).toBeNull();
  });

  it('restores the emoji avatar the folder itself carries', async () => {
    profileFiles.set('/Users/me/B', {
      id: 'b',
      avatar: { type: 'emoji', emoji: '🌿' },
    });
    await openA({
      paths: ['/Users/me/A', '/Users/me/B'],
      activePath: '/Users/me/A',
    });

    await pickFolder('/Users/me/B');

    expect(nameInput()).toHaveValue('B');
    expect(
      document.querySelector('.space-details__avatar-picker .emoji-icon')
    ).toHaveTextContent('🌿');
  });

  it('restores the image avatar the folder carries, resolved against that folder', async () => {
    profileFiles.set('/Volumes/Drive/Vault', {
      id: 'v',
      avatar: { type: 'image', src: 'Assets/logo.png' },
    });
    await openA();

    await pickFolder('/Volumes/Drive/Vault');

    expect(
      document.querySelector('.space-details__avatar-picker img')
    ).toHaveAttribute(
      'src',
      'asset://localhost/Volumes/Drive/Vault/Assets/logo.png'
    );
  });

  it('writes nothing into the folder just because it was selected', async () => {
    await openA();
    const apps = created.length;
    const bootstraps = bootstrap.mock.calls.length;
    const profileWrites = created[0]!.applySpaceProfile.mock.calls.length;

    await pickFolder('/Users/me/Projects/notes');

    expect(created.length).toBe(apps);
    expect(bootstrap.mock.calls.length).toBe(bootstraps);
    expect(created[0]!.applySpaceProfile.mock.calls.length).toBe(profileWrites);
    expect(profileFiles.has('/Users/me/Projects/notes')).toBe(false);
  });

  it('ADR-070: adding a Space from the sidebar never provisions welcome content, and creates nothing in the folder', async () => {
    await openA();
    await pickFolder('/Users/me/Projects/empty-folder');

    await click('Create');

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/Projects/empty-folder')
    );
    expect(tauri.createFolder).not.toHaveBeenCalled();
    for (const app of created) {
      for (const method of ['install', 'resumeIfNeeded', 'verifyInstall', 'markShown'] as const) {
        expect(app.welcomeContentService[method], `${app.vault.root} ${method}`).not.toHaveBeenCalled();
      }
    }
  });

  it('ADR-070: switching Spaces from the selector never provisions welcome content', async () => {
    await openA({
      paths: ['/Users/me/A', '/Other'],
      activePath: '/Users/me/A',
    });

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() => expect(screen.getByTestId('open-root')).toHaveTextContent('/Other'));

    for (const app of created) {
      for (const method of ['install', 'resumeIfNeeded', 'verifyInstall', 'markShown'] as const) {
        expect(app.welcomeContentService[method], `${app.vault.root} ${method}`).not.toHaveBeenCalled();
      }
    }
  });

  it('confirming registers the folder and starts the existing open flow, persisting once it has opened', async () => {
    await openA();
    const gate = deferred<void>();
    gates.set('/Volumes/Drive/Vault', gate);
    await pickFolder('/Volumes/Drive/Vault');

    await click('Create');

    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith(
        '/Volumes/Drive/Vault',
        expect.anything()
      )
    );
    expect(nameInput()).toBeNull();
    // Still opening: the open Space and the stored registry are as before.
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A'],
      activePath: '/Users/me/A',
    });

    await act(async () => gate.resolve());
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/Volumes/Drive/Vault'
      )
    );
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A', '/Volumes/Drive/Vault'],
      activePath: '/Volumes/Drive/Vault',
    });
  });

  it.each([
    ['inside Documents', '/Users/me/Documents/Notes'],
    ['elsewhere inside the home folder', '/Users/me/Projects/notes'],
  ])('opens a confirmed folder %s unchanged', async (_name, picked) => {
    await openA();
    await pickFolder(picked);
    await click('Create');

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent(picked)
    );
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A', picked],
      activePath: picked,
    });
  });

  it('cancelling the native picker changes nothing', async () => {
    await openA();
    const before = SAVED();

    await pickFolder(null);

    expect(nameInput()).toBeNull();
    expect(SAVED()).toBe(before);
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
  });

  it('shows × instead of Go back in the selector’s Space Settings, and × only dismisses it', async () => {
    await openA();
    const before = SAVED();
    const bootstraps = bootstrap.mock.calls.length;
    await pickFolder('/Users/me/Notes');

    expect(nameInput()).not.toBeNull();
    expect(screen.queryByText('Go back')).toBeNull();

    await act(async () =>
      screen.getByRole('button', { name: 'Close' }).click()
    );

    await waitFor(() => expect(nameInput()).toBeNull());
    expect(bootstrap.mock.calls.length).toBe(bootstraps);
    expect(SAVED()).toBe(before);
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
  });

  it('is not dismissed by Escape or a click outside — only by ×', async () => {
    await openA();
    const before = SAVED();
    await pickFolder('/Users/me/Notes');

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      (document.querySelector('.overlay__backdrop') as HTMLElement).click();
    });
    expect(nameInput()).not.toBeNull();

    await act(async () =>
      screen.getByRole('button', { name: 'Close' }).click()
    );
    await waitFor(() => expect(nameInput()).toBeNull());
    expect(SAVED()).toBe(before);
  });

  it('labels the confirm button Create whether the folder is new or already exists', async () => {
    await openA();
    await pickFolder('/Users/me/Notes');
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
  });

  it('shows Go back and no × in the Space Settings reached from the Welcome screen', async () => {
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText(WELCOME);
    await click('Create a new space');
    await screen.findByText('Space name');

    expect(screen.getByText('Go back')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('cancelling Space Settings registers nothing and keeps the active Space', async () => {
    await openA();
    const before = SAVED();
    const bootstraps = bootstrap.mock.calls.length;
    await pickFolder('/Users/me/Notes');

    await act(async () =>
      screen.getByRole('button', { name: 'Close' }).click()
    );
    await waitFor(() => expect(nameInput()).toBeNull());

    expect(nameInput()).toBeNull();
    expect(bootstrap.mock.calls.length).toBe(bootstraps);
    expect(SAVED()).toBe(before);
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    expect(
      screen.getAllByTestId('space-selector')[0]!.querySelectorAll('li')
    ).toHaveLength(1);
  });

  it('does not persist an avatar edited in the dialog unless the dialog is confirmed', async () => {
    await openA();
    const before = SAVED();
    await pickFolder('/Users/me/Notes');

    await act(async () => screen.getByLabelText('Change avatar').click());
    await act(async () =>
      screen.getAllByLabelText('grinning face')[0]!.click()
    );
    expect(
      document.querySelector('.space-details__avatar-picker .emoji-icon')
    ).toHaveTextContent('😀');
    await act(async () =>
      screen.getByRole('button', { name: 'Close' }).click()
    );
    await waitFor(() => expect(nameInput()).toBeNull());

    expect(SAVED()).toBe(before);
    expect(profileFiles.has('/Users/me/Notes')).toBe(false);
    // Choosing the same folder again starts from what is saved, not from the abandoned edit.
    await pickFolder('/Users/me/Notes');
    expect(
      document.querySelector('.space-details__avatar-picker .emoji-icon')
    ).toBeNull();
  });

  it('writes a confirmed avatar into the opened Space, not into the registry', async () => {
    await openA();
    await pickFolder('/Users/me/Notes');
    await act(async () => screen.getByLabelText('Change avatar').click());
    await act(async () =>
      screen.getAllByLabelText('grinning face')[0]!.click()
    );

    await click('Create');

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/Users/me/Notes'
      )
    );
    expect(profileFiles.get('/Users/me/Notes')?.avatar).toEqual({
      type: 'emoji',
      emoji: '😀',
    });
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A', '/Users/me/Notes'],
      activePath: '/Users/me/Notes',
    });
  });

  it('leaves a registered folder’s own avatar untouched unless the user changes it', async () => {
    profileFiles.set('/Users/me/B', {
      id: 'b',
      avatar: { type: 'emoji', emoji: '🌿' },
    });
    await openA({
      paths: ['/Users/me/A', '/Users/me/B'],
      activePath: '/Users/me/A',
    });
    // A trailing slash is the same folder: no duplicate entry.
    await pickFolder('/Users/me/B/');

    await click('Create');

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/B')
    );
    expect(created.at(-1)!.applySpaceProfile).toHaveBeenCalledWith({});
    expect(profileFiles.get('/Users/me/B')?.avatar).toEqual({
      type: 'emoji',
      emoji: '🌿',
    });
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A', '/Users/me/B'],
      activePath: '/Users/me/B',
    });
  });

  it('removing the avatar a folder carries removes it from the Space on confirm', async () => {
    profileFiles.set('/Users/me/B', {
      id: 'b',
      avatar: { type: 'emoji', emoji: '🌿' },
    });
    await openA({
      paths: ['/Users/me/A', '/Users/me/B'],
      activePath: '/Users/me/A',
    });
    await pickFolder('/Users/me/B');
    await act(async () => screen.getByLabelText('Change avatar').click());
    await act(async () => screen.getByLabelText('Remove avatar').click());

    await click('Create');

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/B')
    );
    expect(created.at(-1)!.applySpaceProfile).toHaveBeenCalledWith({
      avatar: null,
    });
    expect(profileFiles.get('/Users/me/B')?.avatar).toBeUndefined();
    expect(profileFiles.get('/Users/me/B')?.id).toBe('b');
  });

  it('confirming the already open Space only applies the avatar to it and opens nothing', async () => {
    await openA();
    const bootstraps = bootstrap.mock.calls.length;
    await pickFolder('/Users/me/A');
    await act(async () => screen.getByLabelText('Change avatar').click());
    await act(async () =>
      screen.getAllByLabelText('grinning face')[0]!.click()
    );

    await click('Create');

    await waitFor(() => expect(nameInput()).toBeNull());
    expect(bootstrap.mock.calls.length).toBe(bootstraps);
    expect(profileFiles.get('/Users/me/A')?.avatar).toEqual({
      type: 'emoji',
      emoji: '😀',
    });
  });

  it('gives a Space that has no identity one when it first opens, and records nothing about it in the registry', async () => {
    await openA();

    expect(profileFiles.get('/Users/me/A')?.id).toBe('id-of-/Users/me/A');
    expect(
      JSON.parse(window.localStorage.getItem('clutter.spaces.v1')!)
    ).toEqual({
      paths: ['/Users/me/A'],
      activePath: '/Users/me/A',
    });
  });

  it('never stores Space metadata in the global registry, whatever the Space carries', async () => {
    profileFiles.set('/Users/me/B', {
      id: 'b',
      avatar: { type: 'emoji', emoji: '🌿' },
    });
    await openA({
      paths: ['/Users/me/A', '/Users/me/B'],
      activePath: '/Users/me/A',
    });
    await pickFolder('/Users/me/B');
    await act(async () => screen.getByLabelText('Change avatar').click());
    await act(async () =>
      screen.getAllByLabelText('grinning face')[0]!.click()
    );
    await click('Create');
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/B')
    );

    const stored = JSON.parse(
      window.localStorage.getItem('clutter.spaces.v1')!
    );
    expect(Object.keys(stored).sort()).toEqual(['activePath', 'paths']);
    expect(window.localStorage.getItem('clutter.spaces.v1')).not.toMatch(
      /emoji|avatar|"id"/
    );
  });

  it('a folder moved or renamed outside Clutter is just opened from its new path; the old entry is left alone', async () => {
    // The Space once lived at /Users/me/Old (now gone) and carries its identity and avatar with it.
    profileFiles.set('/Users/me/Renamed', {
      id: 'same-space',
      avatar: { type: 'emoji', emoji: '🌿' },
    });
    await openA({
      paths: ['/Users/me/A', '/Users/me/Missing Old'],
      activePath: '/Users/me/A',
    });

    await pickFolder('/Users/me/Renamed');
    expect(
      document.querySelector('.space-details__avatar-picker .emoji-icon')
    ).toHaveTextContent('🌿');
    await click('Create');

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/Users/me/Renamed'
      )
    );
    // No relocation: the moved folder is a new path; the unavailable one stays registered as it was.
    expect(JSON.parse(SAVED()!)).toEqual({
      paths: ['/Users/me/A', '/Users/me/Missing Old', '/Users/me/Renamed'],
      activePath: '/Users/me/Renamed',
    });
    expect(profileFiles.get('/Users/me/Renamed')).toEqual({
      id: 'same-space',
      avatar: { type: 'emoji', emoji: '🌿' },
    });
  });

  it('a failed open leaves the registry, the active Space and the folder as they were', async () => {
    await openA();
    const before = SAVED();
    await pickFolder('/Users/me/Stringy');
    await act(async () => screen.getByLabelText('Change avatar').click());
    await act(async () =>
      screen.getAllByLabelText('grinning face')[0]!.click()
    );

    await click('Create');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Permission denied (os error 13)'
    );
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    expect(SAVED()).toBe(before);
  });

  it('keeps the dialog open and explains when the confirmed folder cannot be opened', async () => {
    await openA();
    const before = SAVED();
    await pickFolder('/Volumes/Drive/Denied');

    await click('Create');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Couldn’t open “Denied”/
    );
    expect(nameInput()).not.toBeNull();
    expect(SAVED()).toBe(before);
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    expect(screen.queryByText(WELCOME)).toBeNull();
  });

  describe('renaming the picked folder on Create (ADR-056, renaming a Space’s folder)', () => {
    const RENAME = 'rename_space_folder';
    const renameCalls = () =>
      tauri.invoke.mock.calls.filter(([command]) => command === RENAME);

    /** The Rust command: the folder moves (with the profile inside it) to `<same parent>/<new name>`. */
    function renameSucceeds() {
      tauri.invoke.mockImplementation(
        async (command: string, args: { path: string; newName: string }) => {
          if (command === 'check_rename_parent_access') return { status: 'granted' };
          if (command !== RENAME) return undefined;
          const renamed = `${args.path.slice(0, args.path.lastIndexOf('/'))}/${args.newName}`;
          const profile = profileFiles.get(args.path);
          if (profile) {
            profileFiles.set(renamed, profile);
            profileFiles.delete(args.path);
          }
          return renamed;
        }
      );
    }
    function renameFails(reason: string) {
      tauri.invoke.mockImplementation(async (command: string) => {
        if (command === 'check_rename_parent_access') return { status: 'granted' };
        if (command === RENAME) throw reason;
        return undefined;
      });
    }
    const changeButton = () =>
      screen.getByRole('button', { name: 'Change location' });

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('a refused folder chosen with Change location is explained inline in the dialog, once: it stays open, the draft is unchanged, and no notice repeats it', async () => {
      await openA();
      await pickFolder('/Users/me/Projects/notes');
      expect(nameInput()).toHaveValue('notes');

      tauri.openDialog.mockResolvedValueOnce('/Users');
      await act(async () => changeButton().click());

      const messages = await screen.findAllByText(/Choose a more specific folder/);
      expect(messages).toHaveLength(1); // one account of it: a toast as well would make two
      expect(messages[0]).toHaveAttribute('role', 'alert');
      expect(messages[0]!.closest('.space-details')).not.toBeNull();
      expect(nameInput()).toHaveValue('notes');
      expect(changeButton()).toBeEnabled(); // another folder can be chosen
    });

    it('a folder on an unsupported volume chosen with Change location is explained inline in the dialog, once, and the draft is unchanged', async () => {
      await openA();
      await pickFolder('/Users/me/Projects/notes');
      expect(nameInput()).toHaveValue('notes');

      tauri.checkFilesystem.mockResolvedValueOnce({ status: 'unsupported', filesystem: 'exfat' });
      tauri.openDialog.mockResolvedValueOnce('/Volumes/Stick/other');
      await act(async () => changeButton().click());

      const messages = await screen.findAllByText(/Choose a folder on an APFS drive/);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toHaveAttribute('role', 'alert');
      expect(messages[0]!.closest('.space-details')).not.toBeNull();
      expect(nameInput()).toHaveValue('notes');
      expect(changeButton()).toBeEnabled();
      expect(tauri.invoke).not.toHaveBeenCalledWith('remember_space_access', { path: '/Volumes/Stick/other' });
    });

    it('offers the picked folder’s name, editable, with the location read-only and Change and the avatar kept', async () => {
      await openA();
      await pickFolder('/Users/me/Projects/notes');

      expect(nameInput()).toHaveValue('notes');
      expect(nameInput()).not.toHaveAttribute('readonly');
      expect(document.getElementById('space-details-location')).toHaveAttribute(
        'readonly'
      );
      expect(changeButton()).toBeInTheDocument();
      expect(screen.getByLabelText('Change avatar')).toBeInTheDocument();
    });

    it('keeps the open Space’s name read-only, and offers every other folder’s name for editing', async () => {
      await openA({
        paths: ['/Users/me/A', '/Users/me/B'],
        activePath: '/Users/me/A',
      });

      await pickFolder('/Users/me/A');
      expect(nameInput()).toHaveAttribute('readonly');
      await act(async () =>
        screen.getByRole('button', { name: 'Close' }).click()
      );

      await pickFolder('/Users/me/B'); // registered, but not the open one
      expect(nameInput()).not.toHaveAttribute('readonly');
    });

    it('opens the folder at its own path, renaming nothing, when the name is unchanged', async () => {
      renameSucceeds();
      await openA();
      await pickFolder('/Users/me/Projects/notes');

      await click('Create');

      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Users/me/Projects/notes'
        )
      );
      expect(renameCalls()).toHaveLength(0);
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/A', '/Users/me/Projects/notes'],
        activePath: '/Users/me/Projects/notes',
      });
    });

    it.each([
      [
        'inside the home folder',
        '/Users/me/Projects/notes',
        '/Users/me/Projects/Journal',
      ],
      [
        'inside Documents',
        '/Users/me/Documents/notes',
        '/Users/me/Documents/Journal',
      ],
      [
        'on an external drive, outside the home folder',
        '/Volumes/Drive/notes',
        '/Volumes/Drive/Journal',
      ],
      [
        'somewhere else outside the home folder',
        '/opt/shared/notes',
        '/opt/shared/Journal',
      ],
    ])(
      'renames a folder %s and registers and opens it at the new path',
      async (_where, picked, renamed) => {
        renameSucceeds();
        await openA();
        await pickFolder(picked);
        typeName(' Journal ');

        expect(renameCalls()).toHaveLength(0); // typing alone touches nothing
        await click('Create');

        await waitFor(() =>
          expect(screen.getByTestId('open-root')).toHaveTextContent(renamed)
        );
        expect(renameCalls()).toEqual([
          [RENAME, { path: picked, newName: 'Journal' }],
        ]);
        expect(bootstrap.mock.calls.map(([root]) => root)).not.toContain(
          picked
        ); // the old path is never opened
        expect(JSON.parse(SAVED()!)).toEqual({
          paths: ['/Users/me/A', renamed],
          activePath: renamed,
        });
      }
    );

    it('replaces a registered Space’s entry in place, keeping its position in the list', async () => {
      renameSucceeds();
      await openA({
        paths: ['/Users/me/A', '/Users/me/B', '/Users/me/C'],
        activePath: '/Users/me/A',
      });
      await pickFolder('/Users/me/B');
      typeName('B2');

      await click('Create');

      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Users/me/B2'
        )
      );
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/Users/me/A', '/Users/me/B2', '/Users/me/C'],
        activePath: '/Users/me/B2',
      });
    });

    it('keeps the folder’s contents, stable Space ID and avatar, and records none of it in the registry', async () => {
      renameSucceeds();
      profileFiles.set('/Volumes/Drive/B', {
        id: 'stable-id',
        avatar: { type: 'emoji', emoji: '🌿' },
      });
      await openA({
        paths: ['/Users/me/A', '/Volumes/Drive/B'],
        activePath: '/Users/me/A',
      });
      await pickFolder('/Volumes/Drive/B');
      expect(
        document.querySelector('.space-details__avatar-picker .emoji-icon')
      ).toHaveTextContent('🌿');
      typeName('B2');

      await click('Create');

      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Volumes/Drive/B2'
        )
      );
      // The avatar was not touched (an unchanged avatar is no change, even though the path changed).
      expect(created.at(-1)!.applySpaceProfile).toHaveBeenCalledWith({});
      expect(profileFiles.get('/Volumes/Drive/B2')).toEqual({
        id: 'stable-id',
        avatar: { type: 'emoji', emoji: '🌿' },
      });
      expect(Object.keys(JSON.parse(SAVED()!)).sort()).toEqual([
        'activePath',
        'paths',
      ]);
    });

    it('applies an avatar the user picked to the renamed folder', async () => {
      renameSucceeds();
      await openA();
      await pickFolder('/Users/me/Projects/notes');
      typeName('Journal');
      await act(async () => screen.getByLabelText('Change avatar').click());
      await act(async () =>
        screen.getAllByLabelText('grinning face')[0]!.click()
      );

      await click('Create');

      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Users/me/Projects/Journal'
        )
      );
      expect(profileFiles.get('/Users/me/Projects/Journal')?.avatar).toEqual({
        type: 'emoji',
        emoji: '😀',
      });
    });

    it('changing the folder before confirming renames nothing, and the new folder’s own name is offered', async () => {
      renameSucceeds();
      await openA();
      const before = SAVED();
      await pickFolder('/Users/me/Projects/notes');
      typeName('Edited');

      tauri.openDialog.mockResolvedValueOnce('/Volumes/Drive/other');
      await act(async () => changeButton().click());

      expect(nameInput()).toHaveValue('other');
      expect(document.getElementById('space-details-location')).toHaveValue(
        'Drive/other'
      );
      expect(renameCalls()).toHaveLength(0);
      expect(SAVED()).toBe(before);

      await click('Create');
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Volumes/Drive/other'
        )
      );
      expect(renameCalls()).toHaveLength(0);
    });

    it('cancelling leaves the folder, the registry and the open Space untouched', async () => {
      renameSucceeds();
      await openA({
        paths: ['/Users/me/A', '/Users/me/B'],
        activePath: '/Users/me/A',
      });
      const before = SAVED();
      const bootstraps = bootstrap.mock.calls.length;
      await pickFolder('/Users/me/B');
      typeName('B2');

      await act(async () =>
        screen.getByRole('button', { name: 'Close' }).click()
      );

      await waitFor(() => expect(nameInput()).toBeNull());
      expect(renameCalls()).toHaveLength(0);
      expect(bootstrap.mock.calls.length).toBe(bootstraps);
      expect(SAVED()).toBe(before);
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    });

    it.each([
      ['a name that is already taken', 'File exists (os error 17)'],
      [
        'a permission refusal on an external drive',
        'Permission denied (os error 13)',
      ],
      ['a folder with no grant', 'forbidden path: /Volumes/Drive/notes'],
      ['a read-only volume', 'Read-only file system (os error 30)'],
    ])(
      'a rename that fails (%s) opens and registers nothing, and the dialog stays',
      async (_what, reason) => {
        renameFails(reason);
        await openA({
          paths: ['/Users/me/A', '/Volumes/Drive/notes'],
          activePath: '/Users/me/A',
        });
        const before = SAVED();
        const bootstraps = bootstrap.mock.calls.length;
        await pickFolder('/Volumes/Drive/notes');
        typeName('Taken');

        await click('Create');

        await waitFor(() => expect(renameCalls()).toHaveLength(1));
        expect(nameInput()).toHaveValue('Taken'); // as the user left it
        expect(bootstrap.mock.calls.length).toBe(bootstraps);
        expect(SAVED()).toBe(before); // the registry still names the folder at its old, still existing, path
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Users/me/A'
        );
      }
    );

    it('a name that cannot be a folder name renames nothing', async () => {
      renameSucceeds();
      await openA();
      await pickFolder('/Users/me/Projects/notes');

      for (const name of ['', 'a/b', 'a:b', '..']) {
        typeName(name);
        await click('Create');
      }

      expect(renameCalls()).toHaveLength(0);
      expect(nameInput()).not.toBeNull();
    });

    it('a rename that succeeds but whose open then fails leaves the registry as it was, and nothing is renamed twice', async () => {
      renameSucceeds();
      await openA({
        paths: ['/Users/me/A', '/Users/me/B'],
        activePath: '/Users/me/A',
      });
      const before = SAVED();
      await pickFolder('/Users/me/B');
      typeName('Broken'); // bootstrap refuses any root ending in /Broken

      await click('Create');

      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Broken',
          expect.anything()
        )
      );
      expect(renameCalls()).toHaveLength(1);
      // The registry is written only once a Space opens: it keeps the old entry, as for any failed open, and the
      // folder is now simply at a path the registry does not know (the usual "folder not found" recovery).
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A')
      );
      expect(SAVED()).toBe(before);
    });

    it('a renamed folder that is then refused at confirm keeps the dialog on it; a retry never renames twice', async () => {
      renameSucceeds();
      await openA();
      const before = SAVED();
      await pickFolder('/Users/me/Projects/notes');
      typeName('Denied'); // the probe reports any path containing "Denied" as inaccessible

      await click('Create');

      await waitFor(() => expect(renameCalls()).toHaveLength(1));
      expect(nameInput()).toHaveValue('Denied'); // the dialog follows the folder to its new name and path
      expect(SAVED()).toBe(before);

      await click('Create');

      expect(renameCalls()).toHaveLength(1);
      expect(nameInput()).toHaveValue('Denied');
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A');
    });
  });
});

describe('AppShell: web development runtime', () => {
  it('still opens the in-memory /web-dev-vault with no stored Space and no Welcome dialog', async () => {
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );

    expect(await screen.findByTestId('open-root')).toHaveTextContent(
      '/web-dev-vault'
    );
    expect(screen.queryByText('Let’s create a space')).toBeNull();
  });
});

describe('AppShell: the sidebar across a Space switch', () => {
  async function openFirst() {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    return created[0]!;
  }

  it('never forwards a fixed tab override on Space switch or rollback', async () => {
    localStorage.setItem('clutter-default-sidebar-tab', 'tasks');
    localStorage.setItem('clutter-use-last-sidebar-tab', 'false');
    localStorage.setItem('clutter-startup-behavior', 'last-opened-note');
    await openFirst();
    openFails.add('/Other');
    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(3));
    await waitFor(() => expect(created.at(-1)!.open).toHaveBeenCalled());
    expect(created.map(app => app.vault.root)).toEqual(['/web-dev-vault', '/Other', '/web-dev-vault']);
    for (const app of created) {
      expect(app.open).toHaveBeenCalledWith({ startup: 'last-opened-note' });
    }
  });

  it('does not touch the sidebar of the first Space it opens', async () => {
    const first = await openFirst();
    expect(first.workspace.setSidebarVisible).not.toHaveBeenCalled();
  });

  it.each([
    { visible: true, name: 'expanded' },
    { visible: false, name: 'collapsed' },
  ])(
    'carries a $name sidebar into the Space switched to, before it opens',
    async ({ visible }) => {
      const first = await openFirst();
      first.workspace.isSidebarVisible = visible;

      await act(async () => screen.getByText('switch-other').click());
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
      );

      const second = created[1]!;
      expect(second.workspace.setSidebarVisible).toHaveBeenCalledWith(visible);
      expect(second.workspace.isSidebarVisible).toBe(visible);
      expect(events.indexOf(`sidebar:/Other:${visible}`)).toBeLessThan(
        events.indexOf('open:/Other')
      );
    }
  );

  it('keeps the narrow-window override across the switch, though the layout is rebuilt for the new Space', async () => {
    await openFirst();
    await act(async () => screen.getByText('open-narrow-sidebar').click());
    expect(screen.getByTestId('narrow-override')).toHaveTextContent('true');

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
    );

    expect(screen.getByTestId('narrow-override')).toHaveTextContent('true');
  });

  it('puts the previous Space back with the same sidebar when the switch fails after closing it', async () => {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    openFails.add('/Other');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    created[0]!.workspace.isSidebarVisible = false;

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() => expect(created.length).toBeGreaterThanOrEqual(3));

    const restored = created.at(-1)!;
    expect(restored.vault.root).toBe('/web-dev-vault');
    expect(restored.workspace.setSidebarVisible).toHaveBeenCalledWith(false);
  });
});

describe('AppShell: switching Spaces', () => {
  describe('with unsaved notes in the open Space', () => {
    it('asks first, and keeps the Space open, untouched, when the user keeps editing', async () => {
      seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
      render(
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      );
      await screen.findByText('/web-dev-vault');
      const first = created[0]!;
      first.checkUnsavedBeforeClose.mockResolvedValue(2);

      await act(async () => screen.getByText('switch-other').click());

      expect(await screen.findByText('Switch spaces?')).toBeInTheDocument();
      expect(screen.getByText('You have 2 notes with unsaved changes')).toBeInTheDocument();
      expect(first.snapshotUnsavedWork).toHaveBeenCalledOnce();
      expect(bootstrap).not.toHaveBeenCalledWith('/Other', expect.anything());

      await act(async () => screen.getByRole('button', { name: 'Keep editing' }).click());

      expect(screen.queryByText('Switch spaces?')).toBeNull();
      expect(first.close).not.toHaveBeenCalled();
      expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
      expect(bootstrap).not.toHaveBeenCalledWith('/Other', expect.anything());
    });

    it('switches, and closes the old Space, only after the user chooses to lose the changes', async () => {
      seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
      render(
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      );
      await screen.findByText('/web-dev-vault');
      const first = created[0]!;
      first.checkUnsavedBeforeClose.mockResolvedValue(1);

      await act(async () => screen.getByText('switch-other').click());
      await screen.findByText('Switch spaces?');
      expect(first.close).not.toHaveBeenCalled();

      await act(async () => screen.getByRole('button', { name: 'Switch anyway' }).click());

      await waitFor(() => expect(screen.getByTestId('open-root')).toHaveTextContent('/Other'));
      expect(first.close).toHaveBeenCalledOnce();
    });

    it('says the same thing when no recovery copy was confirmed', async () => {
      seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
      render(
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      );
      await screen.findByText('/web-dev-vault');
      const first = created[0]!;
      first.checkUnsavedBeforeClose.mockResolvedValue(1);
      first.snapshotUnsavedWork.mockResolvedValue(false);

      await act(async () => screen.getByText('switch-other').click());

      expect(await screen.findByText('Switch spaces?')).toBeInTheDocument();
      expect(screen.getByText('You have unsaved changes')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Switch anyway' })).toBeInTheDocument();
    });

    it('does not ask when nothing is unsaved', async () => {
      seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
      render(
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      );
      await screen.findByText('/web-dev-vault');

      await act(async () => screen.getByText('switch-other').click());

      await waitFor(() => expect(screen.getByTestId('open-root')).toHaveTextContent('/Other'));
      expect(screen.queryByText('Switch spaces?')).toBeNull();
    });
  });

  it('keeps the current Space visible and open while the next one is prepared', async () => {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    const first = created[0]!;
    const gate = deferred<void>();
    gates.set('/Other', gate);

    await act(async () => screen.getByText('switch-other').click());

    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith('/Other', expect.anything())
    );
    // Still Space A: shown, not closed, no opening screen, and the other Space not yet opened.
    expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
    expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
    expect(first.close).not.toHaveBeenCalled();
    expect(events).not.toContain('open:/Other');

    await act(async () => gate.resolve());

    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
    );
    expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
  });

  it('closes the old Application before the new one opens, then leaves only the new one running', async () => {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
    );

    expect(events.indexOf('close:/web-dev-vault')).toBeGreaterThan(-1);
    expect(events.indexOf('close:/web-dev-vault')).toBeLessThan(
      events.indexOf('open:/Other')
    );
    expect(
      created
        .filter((app) => app.close.mock.calls.length === 0)
        .map((a) => a.vault.root)
    ).toEqual(['/Other']);
  });

  it('persists the new Space only after it opened, and restores it on the next launch', async () => {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    const gate = deferred<void>();
    const first = render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    gates.set('/Other', gate);

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith('/Other', expect.anything())
    );
    expect(
      JSON.parse(window.localStorage.getItem('clutter.spaces.v1')!).activePath
    ).toBe('/web-dev-vault');

    await act(async () => gate.resolve());
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
    );
    first.unmount();

    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    expect(await screen.findByTestId('open-root')).toHaveTextContent('/Other');
  });

  it('keeps the current Space and reports an error when the destination fails to initialize', async () => {
    seed(['/web-dev-vault', '/Broken'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    const first = created[0]!;

    await act(async () => screen.getByText('switch-broken').click());

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('scan failed')
    );
    expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
    expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
    expect(first.close).not.toHaveBeenCalled();
    expect(created).toHaveLength(1);
    expect(
      JSON.parse(window.localStorage.getItem('clutter.spaces.v1')!).activePath
    ).toBe('/web-dev-vault');
  });

  it('puts the previous Space back when the destination fails while opening, after the old one closed', async () => {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    openFails.add('/Other');

    await act(async () => screen.getByText('switch-other').click());

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('watcher failed')
    );
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/web-dev-vault'
      )
    );
    // The failed destination was closed; a fresh Application serves the restored Space.
    const failed = created.find((app) => app.vault.root === '/Other')!;
    expect(failed.close).toHaveBeenCalled();
    const live = created.filter((app) => app.close.mock.calls.length === 0);
    expect(live.map((app) => app.vault.root)).toEqual(['/web-dev-vault']);
  });

  it('discards a prepared Space the user switched away from before it committed', async () => {
    seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    const first = created[0]!;
    const gate = deferred<void>();
    gates.set('/Other', gate);

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith('/Other', expect.anything())
    );
    // Back to the Space that is already showing.
    await act(async () => screen.getByText('switch-first').click());
    await act(async () => gate.resolve());

    await waitFor(() => {
      const other = created.find((app) => app.vault.root === '/Other');
      expect(other?.close).toHaveBeenCalled();
    });
    expect(
      created.find((app) => app.vault.root === '/Other')!.open
    ).not.toHaveBeenCalled();
    expect(first.close).not.toHaveBeenCalled();
    expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
  });

  it('lets only the newest of two quick switches commit', async () => {
    seed(['/web-dev-vault', '/Other', '/Third'], '/web-dev-vault');
    render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByText('/web-dev-vault');
    const slow = deferred<void>();
    gates.set('/Other', slow);

    await act(async () => screen.getByText('switch-other').click());
    await waitFor(() =>
      expect(bootstrap).toHaveBeenCalledWith('/Other', expect.anything())
    );
    await act(async () => screen.getByText('switch-third').click());
    await waitFor(() =>
      expect(screen.getByTestId('open-root')).toHaveTextContent('/Third')
    );
    await act(async () => slow.resolve());

    const other = created.find((app) => app.vault.root === '/Other')!;
    await waitFor(() => expect(other.close).toHaveBeenCalled());
    expect(other.open).not.toHaveBeenCalled();
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Third');
  });

  it('closes the open Application when the shell unmounts', async () => {
    const view = render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
    await screen.findByTestId('open-root');
    view.unmount();
    expect(created.every((app) => app.close.mock.calls.length >= 1)).toBe(true);
  });

  describe('a Space whose folder is missing', () => {
    async function chooseMissing() {
      seed(['/web-dev-vault', '/Missing', '/Third'], '/web-dev-vault');
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText('/web-dev-vault');
      await act(async () => screen.getByText('switch-missing').click());
      await screen.findByText('Space not found');
    }

    it('opens a "Space not found" confirmation with Change location and Remove space, not an error toast, touching nothing', async () => {
      seed(['/web-dev-vault', '/Missing'], '/web-dev-vault');
      const before = SAVED();
      render(
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
      await screen.findByText('/web-dev-vault');

      await act(async () => screen.getByText('switch-missing').click());

      expect(await screen.findByText('Space not found')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Clutter can’t find this space at its saved location. It may have been moved, renamed, or deleted'
        )
      ).toBeInTheDocument();
      // Which space it is, and where Clutter last had it.
      expect(
        document.querySelector('.missing-space__entry .settings-entry__title')
      ).toHaveTextContent('Missing');
      expect(
        document.querySelector(
          '.missing-space__entry .settings-entry__description'
        )
      ).toHaveTextContent('/Missing');
      expect(
        screen.getByRole('button', { name: 'Change location' })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Remove space' })
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(bootstrap).toHaveBeenCalledTimes(1);
      expect(created[0]!.close).not.toHaveBeenCalled();
      expect(SAVED()).toBe(before);
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/web-dev-vault'
      );
    });

    it('puts Remove space (danger outline) on the left and Change location (primary) on the right', async () => {
      await chooseMissing();
      const change = screen.getByRole('button', { name: 'Change location' });
      const remove = screen.getByRole('button', { name: 'Remove space' });

      expect(
        remove.compareDocumentPosition(change) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(remove).toHaveClass('button--outline-danger');
      expect(change).toHaveClass('button--primary');
      expect(change).not.toHaveClass('button--danger');
    });

    it('runs the safe Change location default on Enter, never Remove space', async () => {
      tauri.isTauri = true;
      await chooseMissing();
      const before = SAVED();
      const surface = screen.getByRole('dialog', { name: 'Space not found' });
      expect(screen.getByRole('button', { name: 'Change location' })).toHaveAttribute('data-overlay-default-action');
      expect(screen.getByRole('button', { name: 'Remove space' })).not.toHaveAttribute('data-overlay-default-action');
      await waitFor(() => expect(surface).toHaveFocus());
      tauri.openDialog.mockResolvedValueOnce(null);
      await act(async () => void fireEvent.keyDown(surface, { key: 'Enter' }));
      expect(tauri.openDialog).toHaveBeenCalledTimes(1);
      // Cancelling the native picker closes the warning, without forgetting the Space.
      expect(screen.queryByRole('dialog', { name: 'Space not found' })).toBeNull();
      expect(SAVED()).toBe(before);
      expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
    });

    it('closing it (Escape) changes nothing', async () => {
      await chooseMissing();
      const before = SAVED();

      await act(
        async () => void fireEvent.keyDown(document, { key: 'Escape' })
      );

      await waitFor(() =>
        expect(screen.queryByText('Space not found')).toBeNull()
      );
      expect(SAVED()).toBe(before);
    });

    it('Remove space forgets only that entry, never touching disk, and it stays gone', async () => {
      await chooseMissing();

      await click('Remove space');

      await waitFor(() =>
        expect(screen.queryByText('Space not found')).toBeNull()
      );
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/web-dev-vault', '/Third'],
        activePath: '/web-dev-vault',
      });
      expect(tauri.createFolder).not.toHaveBeenCalled();
      expect(bootstrap).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/web-dev-vault'
      );
    });

    it('Change location with a refused folder keeps the dialog open and explains inline, once', async () => {
      tauri.isTauri = true;
      await chooseMissing();
      const bootstraps = bootstrap.mock.calls.length;
      tauri.openDialog.mockResolvedValueOnce('/Users');

      await click('Change location');

      const messages = await screen.findAllByText(/Choose a more specific folder/);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toHaveAttribute('role', 'alert');
      expect(messages[0]!.closest('.missing-space')).not.toBeNull();
      expect(screen.getByText('Space not found')).toBeInTheDocument(); // still open: another folder can be chosen
      expect(bootstrap.mock.calls.length).toBe(bootstraps);
    });

    it('Change location: opens the chosen folder straight away — no settings dialog — replacing the entry in place', async () => {
      tauri.isTauri = true;
      await chooseMissing();
      const gate = deferred<void>();
      gates.set('/Users/me/Moved', gate);
      const before = SAVED();
      tauri.openDialog.mockResolvedValueOnce('/Users/me/Moved');

      await click('Change location');

      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Moved',
          expect.anything()
        )
      );
      expect(document.getElementById('space-details-name')).toBeNull();
      expect(screen.queryByText('Space not found')).toBeNull();
      // Still opening: the open space and the saved list are as they were.
      expect(SAVED()).toBe(before);
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/web-dev-vault'
      );

      await act(async () => gate.resolve());
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent(
          '/Users/me/Moved'
        )
      );
      expect(JSON.parse(SAVED()!)).toEqual({
        paths: ['/web-dev-vault', '/Users/me/Moved', '/Third'],
        activePath: '/Users/me/Moved',
      });
      expect(document.getElementById('space-details-name')).toBeNull();
    });

    it('Change location: a folder that fails to open leaves the missing entry as it was', async () => {
      tauri.isTauri = true;
      await chooseMissing();
      const before = SAVED();
      tauri.openDialog.mockResolvedValueOnce('/Users/me/Broken');

      await click('Change location');

      await waitFor(() =>
        expect(bootstrap).toHaveBeenCalledWith(
          '/Users/me/Broken',
          expect.anything()
        )
      );
      await waitFor(() =>
        expect(screen.getByRole('alert')).toBeInTheDocument()
      );
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/web-dev-vault'
      );
      expect(SAVED()).toBe(before);
    });

    it('Change location: cancelling the picker changes nothing', async () => {
      tauri.isTauri = true;
      await chooseMissing();
      const before = SAVED();
      tauri.openDialog.mockResolvedValueOnce(null);

      await click('Change location');

      await waitFor(() =>
        expect(screen.queryByText('Space not found')).toBeNull()
      );
      expect(document.getElementById('space-details-name')).toBeNull();
      expect(bootstrap).toHaveBeenCalledTimes(1);
      expect(SAVED()).toBe(before);
      expect(screen.getByTestId('open-root')).toHaveTextContent(
        '/web-dev-vault'
      );
    });

    it('a Space whose folder has come back opens normally instead', async () => {
      await chooseMissing();
      await act(
        async () => void fireEvent.keyDown(document, { key: 'Escape' })
      );
      await waitFor(() =>
        expect(screen.queryByText('Space not found')).toBeNull()
      );
      probeOverrides.set('/Missing', 'available');

      await act(async () => screen.getByText('switch-missing').click());

      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/Missing')
      );
      expect(screen.queryByText('Space not found')).toBeNull();
    });
  });
});

// "One cause, one actionable explanation" (docs/design-system/writing-and-feedback.md, "Choose the surface"): the failed write of a
// Space's own profile when it opens.
describe('AppShell: a Space profile that cannot be written when it opens', () => {
  async function openWithProfileFailure(error: unknown) {
    profileWriteFails.set('/Users/me/A', error);
    seed(['/Users/me/A'], '/Users/me/A');
    render(
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    );
    await screen.findByTestId('open-root');
    await settle();
  }

  it('an unsupported location is not announced as a settings failure: the note-save notice explains it, once, when it matters', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await openWithProfileFailure(new AtomicNotCommittedError('unsupportedFilesystem', 'exfat'));

    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/A'); // the Space opened
    expect(screen.queryByText('Couldn’t save the space settings')).toBeNull();
    expect(screen.queryByText('Can’t save safely to this location')).toBeNull(); // and no second account of it either
  });

  it('an independent settings failure is still announced', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await openWithProfileFailure(new AtomicNotCommittedError('insufficientSpace', 'no room'));

    expect(await screen.findByText('Couldn’t save the space settings')).toBeInTheDocument();
  });

  it('an unclassified failure is still announced', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await openWithProfileFailure(new Error('boom'));

    expect(await screen.findByText('Couldn’t save the space settings')).toBeInTheDocument();
  });
});

describe('AppShell: a Space whose filesystem Application.bootstrap refuses', () => {
  const EXFAT = unsupportedOpenedSpaceMessage('exfat');
  const REGISTRY = () =>
    JSON.parse(SAVED()!) as { paths: string[]; activePath: string };

  /** Roots whose bootstrap is refused, by the error it refuses with (the check itself is Application’s, tested there). */
  let refused: Map<string, Error>;
  beforeEach(() => {
    tauri.isTauri = true;
    refused = new Map();
    const defaultBootstrap = bootstrap.getMockImplementation()!;
    bootstrap.mockImplementation(async (root: string, ...rest: unknown[]) => {
      const refusal = refused.get(root);
      if (refusal) {
        events.push(`bootstrap:${root}`);
        throw refusal;
      }
      return defaultBootstrap(root, ...rest);
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  const refuseExfat = (root: string) =>
    refused.set(root, new SpaceFilesystemRefusedError('unsupported', EXFAT));
  const RESELECT = needsReselectOpenedSpaceMessage('/Users/me/Projects/Notes');
  const refuseReselect = (root: string) =>
    refused.set(root, new SpaceFilesystemRefusedError('needsReselect', needsReselectOpenedSpaceMessage(root)));

  function renderShell() {
    render(
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    );
  }

  describe('at startup, with no Space open', () => {
    it('says why, then opens the next registered Space that is supported, leaving the registry’s paths as stored', async () => {
      seed(['/Users/me/Usb', '/Users/me/B'], '/Users/me/Usb');
      refuseExfat('/Users/me/Usb');

      renderShell();

      expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/B');
      expect(screen.getByRole('alert')).toHaveTextContent(EXFAT);
      // No dead-end full-screen error, and the refused Space never became an open workspace.
      expect(screen.queryByText(EXFAT, { selector: '.startup-frame *' })).toBeNull();
      expect(created.map((app) => app.vault.root)).toEqual(['/Users/me/B']);
      expect(REGISTRY().paths).toEqual(['/Users/me/Usb', '/Users/me/B']);
      expect(REGISTRY().activePath).toBe('/Users/me/B');
    });

    it('shows the Welcome dialog, with the reason and the registry untouched, when no other Space is supported', async () => {
      seed(['/Users/me/Usb', '/Users/me/Nas'], '/Users/me/Usb');
      refuseExfat('/Users/me/Usb');
      refused.set(
        '/Users/me/Nas',
        new SpaceFilesystemRefusedError('unchecked', UNCHECKED_OPENED_SPACE_MESSAGE)
      );
      const before = SAVED();

      renderShell();

      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(EXFAT);
      expect(screen.queryByTestId('open-root')).toBeNull();
      expect(created).toHaveLength(0);
      // Each refused Space was tried once, not again and again.
      expect(events.filter((e) => e === 'bootstrap:/Users/me/Usb')).toHaveLength(1);
      expect(events.filter((e) => e === 'bootstrap:/Users/me/Nas')).toHaveLength(1);
      expect(SAVED()).toBe(before);
    });

    it('treats a Space whose volume could not be classified the same way, with its own reason', async () => {
      seed(['/Users/me/Nas', '/Users/me/B'], '/Users/me/Nas');
      refused.set(
        '/Users/me/Nas',
        new SpaceFilesystemRefusedError('unchecked', UNCHECKED_OPENED_SPACE_MESSAGE)
      );

      renderShell();

      expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/B');
      expect(screen.getByRole('alert')).toHaveTextContent(UNCHECKED_OPENED_SPACE_MESSAGE);
    });

    it('a Space whose folder access is gone says to select it again, then opens the next registered Space', async () => {
      seed(['/Users/me/Projects/Notes', '/Users/me/B'], '/Users/me/Projects/Notes');
      refuseReselect('/Users/me/Projects/Notes');

      renderShell();

      expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/B');
      expect(screen.getByRole('alert')).toHaveTextContent(RESELECT);
      expect(screen.queryByText(/no longer exists/)).toBeNull();
      expect(created.map((app) => app.vault.root)).toEqual(['/Users/me/B']);
      // Nothing is forgotten: the Space stays registered so it can be selected again.
      expect(REGISTRY().paths).toEqual(['/Users/me/Projects/Notes', '/Users/me/B']);
    });

    it('shows the Welcome dialog with the reason, registry untouched, when no other Space can open', async () => {
      seed(['/Users/me/Projects/Notes'], '/Users/me/Projects/Notes');
      refuseReselect('/Users/me/Projects/Notes');
      const before = SAVED();

      renderShell();

      expect(await screen.findByText(WELCOME)).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(RESELECT);
      expect(created).toHaveLength(0);
      expect(events.filter((e) => e === 'bootstrap:/Users/me/Projects/Notes')).toHaveLength(1);
      expect(SAVED()).toBe(before);
    });

    it('a missing folder keeps its own flow: no unsupported-filesystem message', async () => {
      seed(['/Users/me/Gone', '/Users/me/B'], '/Users/me/Gone');
      refused.set('/Users/me/Gone', new VaultRootMissingError('/Users/me/Gone'));

      renderShell();

      expect(await screen.findByTestId('open-root')).toHaveTextContent('/Users/me/B');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByText(/not on an APFS drive/)).toBeNull();
    });
  });

  describe('when switching from an open Space', () => {
    async function openFirst() {
      seed(['/web-dev-vault', '/Other'], '/web-dev-vault');
      renderShell();
      await screen.findByText('/web-dev-vault');
    }

    it('keeps the open supported Space open and usable, and reports the reason', async () => {
      await openFirst();
      const first = created[0]!;
      refuseExfat('/Other');

      await act(async () => screen.getByText('switch-other').click());

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(EXFAT));
      expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
      expect(first.close).not.toHaveBeenCalled();
      expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
      expect(screen.queryByText(WELCOME)).toBeNull();
      expect(created.map((app) => app.vault.root)).toEqual(['/web-dev-vault']);
      expect(REGISTRY().activePath).toBe('/web-dev-vault');
      expect(REGISTRY().paths).toEqual(['/web-dev-vault', '/Other']);
    });

    it('keeps the open Space fully functional when the destination needs its folder selected again', async () => {
      seed(['/web-dev-vault', '/Users/me/Projects/Notes'], '/web-dev-vault');
      renderShell();
      await screen.findByText('/web-dev-vault');
      const first = created[0]!;
      refuseReselect('/Users/me/Projects/Notes');
      probeOverrides.set('/Users/me/Projects/Notes', 'available'); // the probe let it through: the grant was lost since

      await act(async () => screen.getByText('switch-notes').click());

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(RESELECT));
      expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
      // Space A was never closed, sealed or replaced: the refusal happened while the next one was being prepared.
      expect(first.close).not.toHaveBeenCalled();
      expect(events).not.toContain('close:/web-dev-vault');
      expect(screen.queryByRole('progressbar', { name: OPENING })).toBeNull();
      expect(screen.queryByText(WELCOME)).toBeNull();
      expect(created.map((app) => app.vault.root)).toEqual(['/web-dev-vault']);
      expect(REGISTRY().activePath).toBe('/web-dev-vault');
      expect(REGISTRY().paths).toEqual(['/web-dev-vault', '/Users/me/Projects/Notes']);
    });

    it('does not start a switch to a Space the probe already says needs its folder selected again', async () => {
      seed(['/web-dev-vault', '/Users/me/Projects/Notes'], '/web-dev-vault');
      renderShell();
      await screen.findByText('/web-dev-vault');
      probeOverrides.set('/Users/me/Projects/Notes', 'missing'); // what the probe answers for a folder with no grant

      await act(async () => screen.getByText('switch-notes').click());

      // It opens the "Space not found" flow for that folder, the one every other lost-access Space uses.
      expect(events).not.toContain('bootstrap:/Users/me/Projects/Notes');
      expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
      expect(created[0]!.close).not.toHaveBeenCalled();
    });

    it('still switches to a Space that is supported afterwards', async () => {
      await openFirst();
      refuseExfat('/Other');
      await act(async () => screen.getByText('switch-other').click());
      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

      refused.delete('/Other');
      await act(async () => screen.getByText('switch-other').click());

      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
      );
    });

    it('reclassifies a registered Space whose drive changed: refused now, though it opened before', async () => {
      await openFirst();
      await act(async () => screen.getByText('switch-other').click());
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/Other')
      );
      await act(async () => screen.getByText('switch-first').click());
      await waitFor(() =>
        expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault')
      );

      refuseExfat('/Other'); // the same saved path, a different volume behind it
      await act(async () => screen.getByText('switch-other').click());

      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(EXFAT));
      expect(screen.getByTestId('open-root')).toHaveTextContent('/web-dev-vault');
    });
  });
});

describe('AppShell: Sparkle restart', () => {
  afterEach(() => vi.unstubAllEnvs());

  async function openWithUpdater() {
    vi.stubEnv('VITE_CLUTTER_SPARKLE_UPDATES', '1');
    tauri.isTauri = true;
    let phase = 'ready';
    tauri.invoke.mockImplementation(async (command, args) => {
      if (command !== 'sparkle_update') return undefined;
      if (args.action === 'cancel_restart') phase = 'ready';
      if (args.action === 'commit_restart') phase = 'installing';
      return { phase, version: '0.0.2', error: '' };
    });
    seed(['/Users/me/Active'], '/Users/me/Active');
    render(<ToastProvider><AppShell /></ToastProvider>);
    await screen.findByTestId('open-root');
    return {
      app: created[0]!,
      setPhase: (next: string) => { phase = next; },
      commits: () => tauri.invoke.mock.calls.filter(([command, args]) =>
        command === 'sparkle_update' && args.action === 'commit_restart'
      ),
    };
  }

  it('keeps About free of update controls in direct distribution while the native menu still checks for updates', async () => {
    const { app, commits } = await openWithUpdater();
    fireEvent.click(screen.getByText('open-about'));
    expect(await screen.findByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
    const actions = () => tauri.invoke.mock.calls.filter(([command]) => command === 'sparkle_update').map(([, args]) => args.action);
    expect(actions()).not.toContain('check');
    await waitFor(() => expect(updateMenu.fire).toBeTypeOf('function'));
    const before = actions().length;
    await act(async () => updateMenu.fire!());
    await waitFor(() => expect(actions().filter(action => action === 'check')).toHaveLength(1));
    expect(actions().slice(before).filter(action => action === 'start' || action === 'check')).toEqual(['start', 'check']);
    expect(commits()).toHaveLength(0);
    expect(app.close).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
  });

  it('does not offer a Sparkle check in an ordinary web build', async () => {
    vi.stubEnv('VITE_CLUTTER_SPARKLE_UPDATES', '0');
    seed(['/web-dev-vault'], '/web-dev-vault');
    render(<ToastProvider><AppShell /></ToastProvider>);
    await screen.findByTestId('open-root');
    fireEvent.click(screen.getByText('open-about'));
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
    expect(tauri.invoke.mock.calls.filter(([command]) => command === 'sparkle_update')).toHaveLength(0);
  });

  it('offers an explicit retry after closing the Space once', async () => {
    const { app, setPhase, commits } = await openWithUpdater();
    const closing = deferred<void>();
    app.close.mockReturnValueOnce(closing.promise);
    setPhase('restart_requested');

    await waitFor(() => expect(app.close).toHaveBeenCalledOnce(), { timeout: 3000 });
    expect(commits()).toHaveLength(0);
    await act(async () => closing.resolve());
    await screen.findByText('Restarting Clutter…', {}, { timeout: 3000 });
    expect(commits()).toHaveLength(1);

    setPhase('restart_retry');
    const retry = await screen.findByRole('button', { name: 'Retry restart' }, { timeout: 3000 });
    expect(commits()).toHaveLength(1);
    expect(screen.queryByTestId('open-root')).not.toBeInTheDocument();
    fireEvent.click(retry);
    expect(commits()).toHaveLength(2);
    expect(app.close).toHaveBeenCalledOnce();
    expect(app.checkUnsavedBeforeClose).toHaveBeenCalledOnce();
  });

  it('snapshots unsaved work and cancels the restart when the user keeps editing', async () => {
    const { app, setPhase, commits } = await openWithUpdater();
    app.checkUnsavedBeforeClose.mockResolvedValue(1);
    setPhase('restart_requested');

    const keepEditing = await screen.findByRole('button', { name: 'Keep editing' }, { timeout: 3000 });
    expect(app.snapshotUnsavedWork).toHaveBeenCalledOnce();
    await act(async () => keepEditing.click());
    expect(tauri.invoke).toHaveBeenCalledWith('sparkle_update', { action: 'cancel_restart' });
    expect(commits()).toHaveLength(0);
    expect(app.close).not.toHaveBeenCalled();
    expect(screen.getByTestId('open-root')).toHaveTextContent('/Users/me/Active');
  });
});
