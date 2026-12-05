// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { undo, undoDepth } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';

import { AppLayout } from '../app-layout/AppLayout';
import { SnapshotConsumerContext, type SnapshotConsumer } from '@features/collection/snapshots/SnapshotConsumerContext';
import { WIKILINK_HOVER_DELAY_MS } from './body/WikiLinkHoverPreview';
import { Application } from '@core/application/Application';
import { Vault } from '@core/vault/models/Vault';
import { VaultProjectionBuilder } from '@core/vault/knowledge/VaultProjectionBuilder';
import { KnowledgeGraph } from '@core/vault/models/graph/KnowledgeGraph';
import { InMemoryVaultFileSystem } from '@core/vault/testing/InMemoryVaultFileSystem';
import { PageCreator } from '@core/application/page/PageCreator';
import { PageFactory } from '@core/application/page/PageFactory';
import { PageBuilder } from '@core/vault/ingest/PageBuilder';
import { UuidGenerator } from '@core/shared/identity/UuidGenerator';
import { DailyNoteService } from '@core/application/daily-notes/DailyNoteService';
import type { Page } from '@core/vault/models/Page';
import { __clearAllCachedEditorHistoryForTests } from '@features/markdown/editor/codemirror/editorHistoryCache';

/**
 * Editor identity and isolation through the real AppLayout -> PageHost -> MarkdownEditor composition: an update
 * for one note never reaches another note's editor, a note's cached history comes back with it, and an external
 * write adds exactly one revision (no echo, no duplicate transaction).
 */

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  __clearAllCachedEditorHistoryForTests();
});

afterEach(() => {
  cleanup();
});

const ROOT = '/vault';

function buildNote(id: string, name: string, markdown: string): Page {
  return new PageBuilder(ROOT).build({
    parentId: null,
    page: {
      path: `${ROOT}/${name}.md`,
      directoryPath: ROOT,
      frontmatter: { id },
      frontmatterAnalysis: { aliases: [] },
      content: markdown,
      analysis: {
        headings: [],
        blockReferences: [],
        tasks: [],
        tags: [],
        links: [],
        embeds: [],
      },
    },
  });
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function setup(beforeRender?: (operations: Application['pageOperations']) => void, {
  sourceMarkdown = 'Alpha',
  snapshotService,
}: { sourceMarkdown?: string; snapshotService?: SnapshotConsumer } = {}) {
  const pages = [buildNote('a', 'A', sourceMarkdown), buildNote('b', 'B', 'Beta')];
  const vault = new Vault(
    ROOT,
    pages,
    [],
    [],
    [],
    [],
    new KnowledgeGraph([]),
    new VaultProjectionBuilder(),
    new Map(),
    []
  );
  const fileSystem = new InMemoryVaultFileSystem({ '/vault/A.md': sourceMarkdown, '/vault/B.md': 'Beta' });
  const application = new Application(
    vault,
    fileSystem
  );
  application.attachVault(
    vault,
    new PageCreator(new UuidGenerator(), new PageFactory()),
    new DailyNoteService()
  );
  await application.pageOperations.open('a');

  beforeRender?.(application.pageOperations);
  render(<SnapshotConsumerContext.Provider value={snapshotService}>
    <AppLayout application={application} />
  </SnapshotConsumerContext.Provider>);
  await flush();

  const operations = application.pageOperations;
  const open = async (id: string) => {
    await act(async () => {
      await operations.open(id);
    });
    await flush();
  };
  const view = () =>
    EditorView.findFromDOM(
      document.querySelector<HTMLElement>('.cm-content')!
    )!;
  const doc = () => view().state.doc.toString();
  const revision = (id: string) =>
    operations.getSession(id)!.currentRevision.number;
  const markdown = (id: string) =>
    operations.getSession(id)!.currentRevision.markdown;
  /** A real keystroke in whichever note is showing. */
  const type = async (text: string) => {
    const current = view();
    current.focus();
    await act(async () => {
      current.dispatch({
        changes: { from: current.state.doc.length, insert: text },
        selection: { anchor: current.state.doc.length + text.length },
        userEvent: 'input.type',
      });
    });
  };
  const externalWrite = async (id: string, suffix: string) => {
    await act(async () => {
      await operations.mutateBody(id, (current) => current + suffix);
    });
    await flush();
  };

  return {
    vault,
    fileSystem,
    operations,
    open,
    view,
    doc,
    revision,
    markdown,
    type,
    externalWrite,
  };
}

describe('editor isolation and history across notes', () => {
  it("shows each note's own document and nothing leaks between them", async () => {
    const { open, doc } = await setup();
    expect(doc()).toBe('Alpha');

    await open('b');
    expect(doc()).toBe('Beta');

    await open('a');
    expect(doc()).toBe('Alpha');
  });

  it('returning to a note restores its document and its undo history', async () => {
    const { open, view, doc, type } = await setup();
    await type('!');
    expect(doc()).toBe('Alpha!');

    await open('b');
    await open('a');

    expect(doc()).toBe('Alpha!');
    expect(undoDepth(view().state)).toBe(1);
    undo(view());
    expect(doc()).toBe('Alpha');
  });

  it('an external write to a note that is not showing cannot reach the note that is', async () => {
    const { open, doc, markdown, revision, externalWrite } = await setup();
    await open('b');
    const aBefore = revision('a');
    const bBefore = revision('b');

    await externalWrite('a', ' [ext]');

    expect(doc()).toBe('Beta');
    expect(markdown('b')).toBe('Beta');
    expect(revision('b')).toBe(bBefore);
    expect(revision('a') - aBefore).toBe(1);
  });

  it('the note picks up that write when it is opened again — current content, fresh history, no extra revision', async () => {
    const { open, view, doc, revision, type, externalWrite } = await setup();
    await type('!');
    await open('b');
    await externalWrite('a', ' [ext]');
    const aBefore = revision('a');

    await open('a');

    expect(doc()).toBe('Alpha! [ext]');
    // The cached history belonged to a document that no longer exists, so it is not applied (docTextMatches).
    expect(undoDepth(view().state)).toBe(0);
    expect(revision('a')).toBe(aBefore);
  });

  it('writes and switches in quick succession each land on their own note', async () => {
    const { operations, open, doc, markdown, revision } = await setup();
    // Both notes have been opened, so each has a live session.
    await open('b');
    await open('a');
    const aBefore = revision('a');
    const bBefore = revision('b');

    // Issued back to back, with no render between them.
    await act(async () => {
      await Promise.all([
        operations.mutateBody('a', (current) => `${current} [a1]`),
        operations.open('b'),
        operations.mutateBody('b', (current) => `${current} [b1]`),
      ]);
      await operations.mutateBody('a', (current) => `${current} [a2]`);
      await operations.open('a');
    });
    await flush();

    expect(doc()).toBe('Alpha [a1] [a2]');
    expect(markdown('a')).toBe('Alpha [a1] [a2]');
    expect(markdown('b')).toBe('Beta [b1]');
    expect(revision('a') - aBefore).toBe(2);
    expect(revision('b') - bBefore).toBe(1);

    await open('b');
    expect(doc()).toBe('Beta [b1]');
  });

  it('an external write to the note that is showing adds one revision and is not echoed back', async () => {
    const { doc, revision, externalWrite } = await setup();
    const before = revision('a');

    await externalWrite('a', ' [ext]');

    expect(doc()).toBe('Alpha [ext]');
    expect(revision('a') - before).toBe(1);
  });

  /**
   * The real scheduler, no act(): React decides when to render, as in the app. The guarantee is that an external
   * write has reached the editor by the time any later input event can run, so the next keystroke is made from
   * the text the session already holds and both survive. (The previous version of this test dispatched the
   * keystroke inside act(), which defers rendering and so stood in for the gap rather than reproducing it.)
   */
  describe('an external write followed by a keystroke (real scheduler, no act)', () => {
    const realScheduler = async <T,>(run: () => Promise<T>): Promise<T> => {
      const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      env.IS_REACT_ACT_ENVIRONMENT = false;
      try {
        return await run();
      } finally {
        env.IS_REACT_ACT_ENVIRONMENT = true;
      }
    };
    const microtasks = async () => {
      for (let i = 0; i < 50; i++) {
        await Promise.resolve();
      }
    };
    const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

    it('the editor shows the write before any later task, and the next keystroke keeps both', async () => {
      const { operations, view, doc, markdown, revision } = await setup();
      view().focus();
      const before = revision('a');

      await realScheduler(async () => {
        await operations.mutateBody('a', (text) => `${text} [ext]`);
        await microtasks();
        // Only microtasks have run. The editor already holds the external text, so an input event queued behind
        // this point is made from it.
        expect(doc()).toBe('Alpha [ext]');

        const current = view();
        current.dispatch({
          changes: { from: current.state.doc.length, insert: '!' },
          selection: { anchor: current.state.doc.length + 1 },
          userEvent: 'input.type',
        });
        await nextTask();
      });

      expect(markdown('a')).toBe('Alpha [ext]!');
      expect(doc()).toBe('Alpha [ext]!');
      // One revision for the write, one for the keystroke; the sync adds none.
      expect(revision('a') - before).toBe(2);
      expect(view().state.selection.main.head).toBe('Alpha [ext]!'.length);
    });

    it('a write from a non-React task (timer) reaches the editor before the next task', async () => {
      const { operations, view, doc, markdown } = await setup();
      view().focus();

      await realScheduler(async () => {
        await new Promise<void>((resolve) => {
          setTimeout(async () => {
            await operations.mutateBody('a', (text) => `${text} [t]`);
            await microtasks();
            expect(doc()).toBe('Alpha [t]');
            resolve();
          }, 0);
        });
        const current = view();
        current.dispatch({
          changes: { from: 0, insert: '>' },
          userEvent: 'input.type',
        });
        await nextTask();
      });

      expect(markdown('a')).toBe('>Alpha [t]');
      expect(doc()).toBe('>Alpha [t]');
    });

    it('alternating keystrokes and external writes lose neither', async () => {
      const { operations, view, doc, markdown } = await setup();
      view().focus();

      await realScheduler(async () => {
        for (let i = 0; i < 4; i++) {
          await operations.mutateBody('a', (text) => `${text}<${i}>`);
          await microtasks();
          const current = view();
          current.dispatch({
            changes: { from: current.state.doc.length, insert: String(i) },
            userEvent: 'input.type',
          });
          await nextTask();
        }
      });

      const expected = 'Alpha<0>0<1>1<2>2<3>3';
      expect(markdown('a')).toBe(expected);
      expect(doc()).toBe(expected);
    });
  });
});

describe('archiving the open note while the editor still accepts input', () => {
  it('refuses keystrokes at admission before React reconfigures the editor, and at archive installation', async () => {
    let onHold = () => {};
    let unsubscribeHold = () => {};
    const { vault, operations, view, doc, markdown, revision } = await setup(ops => {
      // Register before PageHost subscribes: synchronously exercise the
      // live transaction guard while the rendered editor is still editable.
      unsubscribeHold = ops.subscribeStructuralEdits(() => {
        if (ops.isStructuralEditBlocked('a')) onHold();
      });
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    view().focus();
    const originalView = view();
    const beforeRevision = revision('a');
    let attempts = 0;
    let holdAttempts = 0;
    let installAttempts = 0;
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previousActEnvironment = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;

    // ADR-083 moves the earliest refusal boundary from Vault installation
    // to admitted edit-hold publication. Keep both synchronous probes.
    const assertRefused = (beforeRender: boolean) => {
      const current = view();
      expect(current).toBe(originalView);
      expect(operations.isStructuralEditBlocked('a')).toBe(true);
      if (beforeRender) expect(current.state.readOnly).toBe(false);
      const selection = current.state.selection;
      const depth = undoDepth(current.state);

      attempts++;
      current.dispatch({
        changes: { from: current.state.doc.length, insert: '1' },
        selection: { anchor: current.state.doc.length + 1 },
        userEvent: 'input.type',
      });
      current.dispatch({
        changes: { from: current.state.doc.length, insert: '2' },
        userEvent: 'input.type',
      });
      expect(current.state.doc.toString()).toBe('Alpha');
      expect(markdown('a')).toBe('Alpha');
      expect(revision('a')).toBe(beforeRevision);
      expect(current.state.selection.eq(selection)).toBe(true);
      expect(undoDepth(current.state)).toBe(depth);
    };
    onHold = () => {
      holdAttempts++;
      assertRefused(true);
    };
    const unsubscribe = vault.subscribe(() => {
      const page = vault.getPage('a');
      if (installAttempts || !page || !vault.isPageEffectivelyArchived(page)) return;
      installAttempts++;
      assertRefused(false);
    });

    try {
      await operations.archive('a');
      await new Promise<void>((resolve) => setTimeout(resolve, 60));
      expect(holdAttempts).toBe(1);
      expect(installAttempts).toBe(1);
      expect(attempts).toBe(2);

      // Also verify the settled read-only state rejects input, with no
      // remount, new revision, history step or error.
      const current = view();
      expect(current).toBe(originalView);
      expect(current.state.readOnly).toBe(true);
      current.dispatch({
        changes: { from: current.state.doc.length, insert: '3' },
        userEvent: 'input.type',
      });
      expect(doc()).toBe('Alpha');
      expect(markdown('a')).toBe('Alpha');
      expect(revision('a')).toBe(beforeRevision);
      expect(undoDepth(current.state)).toBe(0);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
      unsubscribeHold();
      env.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
      errors.mockRestore();
    }
  });
});

describe('structural read-only through PageHost (ADR-083)', () => {
  it('refuses a body transaction during an admitted archive and resumes the same editor after failure', async () => {
    const { fileSystem, operations, view, doc, type, revision } = await setup();
    const initialView = view();
    let entered!: () => void, release!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    const held = new Promise<void>(resolve => { release = resolve; });
    const move = vi.spyOn(fileSystem, 'moveFile').mockImplementation(async () => {
      entered();
      await held;
      throw new Error('archive refused');
    });
    let archive!: Promise<void>;
    await act(async () => {
      archive = operations.archive('a');
      void archive.catch(() => {});
      await started;
    });
    const before = revision('a');
    expect(operations.isStructuralEditBlocked('a')).toBe(true);
    await type(' blocked');
    expect(doc()).toBe('Alpha');
    expect(revision('a')).toBe(before);
    await act(async () => {
      release();
      await expect(archive).rejects.toThrow('archive refused');
    });
    move.mockRestore();
    expect(view()).toBe(initialView);
    expect(operations.isStructuralEditBlocked('a')).toBe(false);
    await type(' allowed');
    expect(doc()).toBe('Alpha allowed');
    expect(revision('a')).toBe(before + 1);
  });
});

describe('WikiLink hover through the real PageHost and CodeMirror widget', () => {
  it('resolves the target instead of the alias, borrows visible demand and closes on navigation without editing', async () => {
    const service: SnapshotConsumer = {
      request: vi.fn(() => true),
      getState: () => ({ status: 'pending' }),
      getSnapshot: () => 0,
      subscribe: () => () => {},
      retainVisible: vi.fn(() => () => {}),
      reportImageFailure: vi.fn(),
    };
    const sourceMarkdown = 'Alpha [[B|Alias]]';
    const { view, doc, open, revision } = await setup(undefined, { sourceMarkdown, snapshotService: service });
    const original = view();
    await act(async () => {
      original.dispatch({ selection: { anchor: 0 } });
    });
    const widget = original.dom.querySelector<HTMLElement>('.tok-wikilink')!;
    expect(widget).toHaveTextContent('Alias');
    const before = revision('a');
    const selection = original.state.selection;
    const depth = undoDepth(original.state);
    const focus = document.activeElement;
    fireEvent.mouseOver(widget);
    await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, WIKILINK_HOVER_DELAY_MS + 30)); });
    const preview = document.querySelector('.wikilink-hover-preview');
    expect(preview).not.toBeNull();
    expect(preview).toHaveTextContent('B');
    expect(preview).not.toHaveTextContent('Alias');
    expect(service.request).toHaveBeenCalledWith('b', 'visible');
    expect(doc()).toBe(sourceMarkdown);
    expect(revision('a')).toBe(before);
    expect(original.state.selection.eq(selection)).toBe(true);
    expect(undoDepth(original.state)).toBe(depth);
    expect(document.activeElement).toBe(focus);
    await open('b');
    expect(document.querySelector('.wikilink-hover-preview')).toBeNull();
    expect(doc()).toBe('Beta');
    expect(revision('a')).toBe(before);
  });
});
