// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';

import { useRef, useState, type MutableRefObject } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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

import { Overlay } from './Overlay';
import { hasOpenOverlay } from './hooks/useEscape';
import { hasOwnedOverlayFocusScope, overlayFocusScopeForTarget } from './overlayFocusScope';
import { Menu } from '../menu/Menu';
import { BlockMenuOverlay, type BlockMenuAnchor } from '../menu/BlockMenuOverlay';
import type { OverlayAlignment, OverlayScrim, OverlaySide } from './Overlay.types';

type RectInput = {
  top: number;
  left: number;
  width: number;
  height: number;
};

function createRect({ top, left, width, height }: RectInput): DOMRect {
  return {
    x: left,
    y: top,
    top,
    left,
    right: left + width,
    bottom: top + height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

type HarnessProps = {
  initialOpen?: boolean;
  side?: OverlaySide;
  alignment?: OverlayAlignment;
  offset?: number;
  backdrop?: false | 'transparent' | 'tinted';
  scrim?: OverlayScrim;
  animate?: boolean;
  onClose?: () => void;
};

function Harness({
  initialOpen = true,
  side,
  alignment,
  offset,
  backdrop,
  scrim,
  animate,
  onClose,
}: HarnessProps) {
  const [open, setOpen] = useState(initialOpen);
  const anchorRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        data-testid="overlay-anchor"
        onClick={() => setOpen(true)}
      >
        Open overlay
      </button>

      <Overlay
        open={open}
        anchorRef={anchorRef}
        side={side}
        alignment={alignment}
        offset={offset}
        backdrop={backdrop}
        scrim={scrim}
        animate={animate}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
      >
        <button type="button">Overlay action</button>
      </Overlay>
    </>
  );
}

type CenteredHarnessProps = {
  initialOpen?: boolean;
  onClose?: () => void;
};

function CenteredHarness({ initialOpen = true, onClose }: CenteredHarnessProps) {
  const [open, setOpen] = useState(initialOpen);
  const returnFocusRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={returnFocusRef}
        type="button"
        data-testid="return-focus-target"
      >
        Open centered overlay
      </button>

      <Overlay
        position="centered"
        open={open}
        returnFocusRef={returnFocusRef}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
      >
        <button type="button">Centered action</button>
      </Overlay>
    </>
  );
}

let anchorRect: DOMRect;
let surfaceRect: DOMRect;

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1024,
  });

  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: 768,
  });

  anchorRect = createRect({
    top: 100,
    left: 200,
    width: 100,
    height: 40,
  });

  surfaceRect = createRect({
    top: 0,
    left: 0,
    width: 160,
    height: 120,
  });

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function getBoundingClientRect(this: HTMLElement) {
      if (this.classList.contains('overlay__surface')) {
        return surfaceRect;
      }

      if (this.dataset.testid === 'overlay-anchor') {
        return anchorRect;
      }

      return createRect({
        top: 0,
        left: 0,
        width: 0,
        height: 0,
      });
    }
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Overlay', () => {
  it('fills the viewport without collision padding and reuses modal background ownership', () => {
    const onClose = vi.fn();
    const ui = (open: boolean) => <>
      <button type="button">Background action</button>
      <Overlay position="viewport" open={open} modal animate={false}
        dismissible={false} onClose={onClose} aria-label="Opening">
        <span role="progressbar" aria-label="Loading" />
      </Overlay>
    </>;
    const { rerender } = render(ui(true));
    const surface = screen.getByRole('dialog', { name: 'Opening' });
    expect(surface.style.inset).toMatch(/^0(?:px)?$/);
    expect(surface.style.top).not.toBe('8px');
    const background = screen.getByText('Background action');
    expect(background.closest('[inert]')).not.toBeNull();
    fireEvent.keyDown(surface, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    rerender(ui(false));
    expect(background.closest('[inert]')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('does not render when closed', () => {
    render(<Harness initialOpen={false} />);

    expect(screen.queryByText('Overlay action')).toBeNull();
    expect(document.body.querySelector('.overlay')).toBeNull();
  });

  it('renders its content in a portal attached to document.body', () => {
    const { container } = render(<Harness />);

    expect(screen.getByText('Overlay action')).not.toBeNull();
    expect(container.querySelector('.overlay')).toBeNull();
    expect(document.body.querySelector('.overlay')).not.toBeNull();
  });

  it('uses bottom and start as the default position', async () => {
    render(<Harness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;
    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('146px');
      expect(surface.style.left).toBe('200px');
    });

    expect(content.style.transformOrigin).toBe('top left');
    expect(content.classList.contains('overlay__content--animated')).toBe(true);
    expect(content.classList.contains('overlay__content--bottom')).toBe(true);
  });

  it('positions end alignment against the far edge of the anchor', async () => {
    render(<Harness side="bottom" alignment="end" />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;
    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('146px');
      expect(surface.style.left).toBe('140px');
    });

    expect(content.style.transformOrigin).toBe('top right');
    expect(content.classList.contains('overlay__content--bottom')).toBe(true);
  });

  it('centers a side overlay vertically on the anchor (left, center)', async () => {
    render(<Harness side="left" alignment="center" />);

    const surface = document.body.querySelector('.overlay__surface') as HTMLDivElement;
    const content = document.body.querySelector('.overlay__content') as HTMLDivElement;

    // anchor: top 100, height 40 → middle at 120; surface height 120 → top 60.
    // left of the anchor: 200 − 160 (surface width) − 6 (offset) = 34.
    await waitFor(() => {
      expect(surface.style.top).toBe('60px');
      expect(surface.style.left).toBe('34px');
    });

    expect(content.style.transformOrigin).toBe('right center');
    expect(content.classList.contains('overlay__content--left')).toBe(true);
  });

  it('centers a bottom overlay horizontally on the anchor', async () => {
    render(<Harness side="bottom" alignment="center" />);

    const surface = document.body.querySelector('.overlay__surface') as HTMLDivElement;
    const content = document.body.querySelector('.overlay__content') as HTMLDivElement;

    // anchor: left 200, width 100 → middle at 250; surface width 160 → left 170.
    await waitFor(() => {
      expect(surface.style.top).toBe('146px');
      expect(surface.style.left).toBe('170px');
    });

    expect(content.style.transformOrigin).toBe('top center');
  });

  it('omits animation classes when animation is disabled', () => {
    render(<Harness animate={false} />);

    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    expect(content.classList.contains('overlay__content--animated')).toBe(
      false
    );
    expect(content.classList.contains('overlay__content--bottom')).toBe(false);
  });

  it('closes when the backdrop is clicked', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    const backdrop = document.body.querySelector(
      '.overlay__backdrop'
    ) as HTMLDivElement;

    fireEvent.click(backdrop);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Overlay action')).toBeNull();
  });

  it('a backdrop click does not bubble into an ancestor click handler (React bubbles portaled events through the component tree, not the DOM tree)', () => {
    const onClose = vi.fn();
    const onAncestorClick = vi.fn();

    render(
      <div onClick={onAncestorClick}>
        <Harness onClose={onClose} />
      </div>
    );

    const backdrop = document.body.querySelector(
      '.overlay__backdrop'
    ) as HTMLDivElement;

    fireEvent.click(backdrop);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAncestorClick).not.toHaveBeenCalled();
  });

  it('defaults to the default scrim strength without an explicit scrim class', () => {
    render(<Harness backdrop="tinted" />);

    const backdrop = document.body.querySelector(
      '.overlay__backdrop'
    ) as HTMLDivElement;

    expect(backdrop.classList.contains('overlay__backdrop--tinted')).toBe(
      true
    );
    expect(
      backdrop.classList.contains('overlay__backdrop--scrim-strong')
    ).toBe(false);
  });

  it('applies the strong scrim class when scrim="strong"', () => {
    render(<Harness backdrop="tinted" scrim="strong" />);

    const backdrop = document.body.querySelector(
      '.overlay__backdrop'
    ) as HTMLDivElement;

    expect(
      backdrop.classList.contains('overlay__backdrop--scrim-strong')
    ).toBe(true);
  });

  it('does not render a backdrop when backdrop is disabled', () => {
    render(<Harness backdrop={false} />);

    expect(document.body.querySelector('.overlay__backdrop')).toBeNull();
    expect(screen.getByText('Overlay action')).not.toBeNull();
  });

  it('closes when Escape is pressed', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Overlay action')).toBeNull();
  });

  it('ignores keyboard keys other than Escape', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Enter' });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Overlay action')).not.toBeNull();
  });

  it('restores focus to the anchor after closing', async () => {
    render(<Harness />);

    const anchor = screen.getByTestId('overlay-anchor');
    const overlayAction = screen.getByText('Overlay action');

    overlayAction.focus();
    expect(document.activeElement).toBe(overlayAction);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(document.activeElement).toBe(anchor);
    });
  });

  it('suppressReturnFocusRef, set true before closing, skips exactly that one restoration and resets itself for the next close', async () => {
    function SuppressibleHarness({
      suppressReturnFocusRef,
    }: {
      suppressReturnFocusRef: MutableRefObject<boolean>;
    }) {
      const [open, setOpen] = useState(true);
      const anchorRef = useRef<HTMLButtonElement>(null);

      return (
        <>
          <button
            ref={anchorRef}
            type="button"
            data-testid="overlay-anchor"
            onClick={() => setOpen(true)}
          >
            Open overlay
          </button>
          <Overlay
            open={open}
            anchorRef={anchorRef}
            suppressReturnFocusRef={suppressReturnFocusRef}
            onClose={() => setOpen(false)}
          >
            <button type="button">Overlay action</button>
          </Overlay>
        </>
      );
    }

    function Wrapper() {
      const suppressReturnFocusRef = useRef(false);
      return (
        <>
          <button
            type="button"
            data-testid="suppress-trigger"
            onClick={() => {
              suppressReturnFocusRef.current = true;
            }}
          >
            Suppress next
          </button>
          <SuppressibleHarness suppressReturnFocusRef={suppressReturnFocusRef} />
        </>
      );
    }

    render(<Wrapper />);

    const anchor = screen.getByTestId('overlay-anchor');
    const overlayAction = screen.getByText('Overlay action');

    // Suppressed close: focus stays wherever it already is (does NOT jump
    // to the anchor).
    fireEvent.click(screen.getByTestId('suppress-trigger'));
    overlayAction.focus();
    expect(document.activeElement).toBe(overlayAction);

    fireEvent.keyDown(document, { key: 'Escape' });

    // Give any (incorrect) restoration a chance to happen before asserting
    // it didn't.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).not.toBe(anchor);

    // Reopen (without suppressing again) and close normally — the flag
    // must have been consumed/reset by the suppressed close above, so
    // this later, ordinary close still restores focus as usual.
    fireEvent.click(anchor);
    const overlayActionAgain = screen.getByText('Overlay action');
    overlayActionAgain.focus();
    expect(document.activeElement).toBe(overlayActionAgain);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(document.activeElement).toBe(anchor);
    });
  });

  it('flips above the anchor when there is not enough room below', async () => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 300,
    });

    anchorRect = createRect({
      top: 260,
      left: 100,
      width: 80,
      height: 20,
    });

    surfaceRect = createRect({
      top: 0,
      left: 0,
      width: 120,
      height: 100,
    });

    render(<Harness side="bottom" alignment="start" offset={6} />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;
    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.bottom).toBe('46px');
      expect(surface.style.left).toBe('100px');
    });

    expect(content.style.transformOrigin).toBe('bottom left');
    expect(content.classList.contains('overlay__content--top')).toBe(true);
  });

  it('flips to the left when there is not enough room on the right', async () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 300,
    });

    anchorRect = createRect({
      top: 100,
      left: 260,
      width: 20,
      height: 40,
    });

    surfaceRect = createRect({
      top: 0,
      left: 0,
      width: 120,
      height: 100,
    });

    render(<Harness side="right" alignment="start" offset={6} />);

    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(content.style.transformOrigin).toBe('right top');
    });

    expect(content.classList.contains('overlay__content--left')).toBe(true);
  });

  it('preserves end alignment when the side flips', async () => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 300,
    });

    anchorRect = createRect({
      top: 260,
      left: 100,
      width: 80,
      height: 20,
    });

    surfaceRect = createRect({
      top: 0,
      left: 0,
      width: 120,
      height: 100,
    });

    render(<Harness side="bottom" alignment="end" offset={6} />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;
    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.bottom).toBe('46px');
      expect(surface.style.left).toBe('60px');
    });

    expect(content.style.transformOrigin).toBe('bottom right');
    expect(content.classList.contains('overlay__content--top')).toBe(true);
  });

  it('repositions when a scroll event moves the anchor', async () => {
    render(<Harness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('146px');
    });

    anchorRect = createRect({
      top: 180,
      left: 220,
      width: 100,
      height: 40,
    });

    fireEvent.scroll(document);

    await waitFor(() => {
      expect(surface.style.top).toBe('226px');
      expect(surface.style.left).toBe('220px');
    });
  });

  it('repositions when the window is resized', async () => {
    render(<Harness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('146px');
    });

    anchorRect = createRect({
      top: 140,
      left: 260,
      width: 100,
      height: 40,
    });

    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      expect(surface.style.top).toBe('186px');
      expect(surface.style.left).toBe('260px');
    });
  });

  it('repositions when the anchor moves for a reason that fires neither a resize nor a scroll event (e.g. a sibling/ancestor layout change, such as a cover image animating into the page)', async () => {
    render(<Harness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('146px');
    });

    // Simulates the anchor's own box being unchanged in size (still
    // 100x40, same as the original anchorRect) but shifted on screen —
    // exactly what a layout reflow elsewhere in the document does, and
    // exactly the case ResizeObserver (which only reports size changes)
    // cannot detect. Deliberately fires no window resize/scroll event.
    anchorRect = createRect({
      top: 300,
      left: 400,
      width: 100,
      height: 40,
    });

    await waitFor(() => {
      expect(surface.style.top).toBe('346px');
      expect(surface.style.left).toBe('400px');
    });
  });
});

describe('Overlay centered positioning', () => {
  it('centers the surface in the viewport without an anchor', async () => {
    render(<CenteredHarness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;
    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('324px');
      expect(surface.style.left).toBe('432px');
    });

    expect(content.style.transformOrigin).toBe('center center');
    expect(content.classList.contains('overlay__content--center')).toBe(true);
  });

  it('uses a scale-only centered entrance animation', () => {
    render(<CenteredHarness />);

    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    expect(content.classList.contains('overlay__content--animated')).toBe(true);
    expect(content.classList.contains('overlay__content--center')).toBe(true);
  });

  it('consumes background Escape before a focused editor or later document listener can handle it', () => {
    const onClose = vi.fn();
    const editorKey = vi.fn();
    const documentKey = vi.fn();
    render(<><div contentEditable suppressContentEditableWarning data-testid="background-editor"
      onKeyDown={editorKey}>Selected source</div><CenteredHarness onClose={onClose} /></>);
    const editor = screen.getByTestId('background-editor');
    editor.focus();
    expect(editor).toHaveFocus();
    document.addEventListener('keydown', documentKey);
    try {
      expect(fireEvent.keyDown(editor, { key: 'Escape' })).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(editorKey).not.toHaveBeenCalled();
      expect(documentKey).not.toHaveBeenCalled();
      expect(screen.queryByText('Centered action')).toBeNull();
      fireEvent.keyDown(editor, { key: 'Escape' });
      expect(editorKey).toHaveBeenCalledTimes(1);
      expect(documentKey).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', documentKey);
    }
  });

  it('closes only the topmost nested anchored overlay when Escape originates in the background', () => {
    const parentClose = vi.fn(), childClose = vi.fn(), backgroundKey = vi.fn();
    function Nested() {
      const [parent, setParent] = useState(true);
      const [child, setChild] = useState(false);
      const anchor = useRef<HTMLButtonElement>(null);
      return <>
        <div contentEditable suppressContentEditableWarning data-testid="background" onKeyDown={backgroundKey}>Source</div>
        <Overlay position="centered" open={parent} onClose={() => { parentClose(); setParent(false); }}>
          <button ref={anchor} onClick={() => setChild(true)}>Open child</button>
          <Overlay anchorRef={anchor} open={child} onClose={() => { childClose(); setChild(false); }}>
            <button>Child action</button>
          </Overlay>
        </Overlay>
      </>;
    }
    render(<Nested />);
    fireEvent.click(screen.getByText('Open child'));
    const background = screen.getByTestId('background');
    background.focus();
    fireEvent.keyDown(background, { key: 'Escape' });
    expect(childClose).toHaveBeenCalledTimes(1);
    expect(parentClose).not.toHaveBeenCalled();
    expect(screen.queryByText('Child action')).toBeNull();
    expect(screen.getByText('Open child')).toBeInTheDocument();
    expect(backgroundKey).not.toHaveBeenCalled();
    fireEvent.keyDown(background, { key: 'Escape' });
    expect(parentClose).toHaveBeenCalledTimes(1);
    expect(backgroundKey).not.toHaveBeenCalled();
  });

  it('leaves Escape inside an overlay available to a control that consumes it', () => {
    const close = vi.fn(), controlKey = vi.fn();
    render(<Overlay position="centered" open onClose={close}>
      <input aria-label="Overlay input" onKeyDown={event => {
        if (event.key === 'Escape') {
          controlKey();
          event.preventDefault();
          event.stopPropagation();
        }
      }} />
    </Overlay>);
    fireEvent.keyDown(screen.getByLabelText('Overlay input'), { key: 'Escape' });
    expect(controlKey).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });

  it('retains anchored-only input Escape handling and ordinary dismissal', () => {
    const close = vi.fn(), inputKey = vi.fn();
    function AnchoredInput() {
      const anchor = useRef<HTMLInputElement>(null);
      return <><input ref={anchor} aria-label="Picker input" onKeyDown={inputKey} />
        <Overlay open anchorRef={anchor} backdrop={false} onClose={close}>Suggestions</Overlay></>;
    }
    render(<AnchoredInput />);
    fireEvent.keyDown(screen.getByLabelText('Picker input'), { key: 'Escape' });
    expect(inputKey).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('restores focus to returnFocusRef when a centered overlay closes', async () => {
    render(<CenteredHarness />);

    const trigger = screen.getByTestId('return-focus-target');
    const centeredAction = screen.getByText('Centered action');

    centeredAction.focus();
    expect(document.activeElement).toBe(centeredAction);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it('does not reposition centered overlays when the window scrolls', async () => {
    render(<CenteredHarness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.top).toBe('324px');
      expect(surface.style.left).toBe('432px');
    });

    fireEvent.scroll(document);

    expect(surface.style.top).toBe('324px');
    expect(surface.style.left).toBe('432px');
  });

  it('repositions centered overlays when the window is resized', async () => {
    render(<CenteredHarness />);

    const surface = document.body.querySelector(
      '.overlay__surface'
    ) as HTMLDivElement;

    await waitFor(() => {
      expect(surface.style.left).toBe('432px');
    });

    surfaceRect = createRect({
      top: 0,
      left: 0,
      width: 200,
      height: 100,
    });

    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 800,
    });

    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 600,
    });

    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      expect(surface.style.top).toBe('250px');
      expect(surface.style.left).toBe('300px');
    });
  });
});

describe('Overlay — a right-click while open dismisses it', () => {
  const rightClick = (target: Element) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    fireEvent(target, event);
    return event;
  };

  function Harness({ initiallyOpen = true, dismissible = true, dismissOnContextMenu }: { initiallyOpen?: boolean; dismissible?: boolean; dismissOnContextMenu?: boolean }) {
    const [open, setOpen] = useState(initiallyOpen);
    const anchorRef = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={anchorRef} onClick={() => setOpen(true)}>
          anchor
        </button>
        <div data-testid="row" onContextMenu={() => setOpen(true)}>
          row
        </div>
        <Overlay open={open} onClose={() => setOpen(false)} anchorRef={anchorRef} dismissible={dismissible} dismissOnContextMenu={dismissOnContextMenu}>
          <div>content</div>
          <input aria-label="field" />
        </Overlay>
      </>
    );
  }

  it('dismisses on a right-click anywhere and prevents the native menu', () => {
    render(<Harness />);

    const event = rightClick(document.body);

    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByText('content')).not.toBeInTheDocument();
  });

  it('stops the event, so another context-menu handler cannot open a replacement in the same interaction', () => {
    render(<Harness />);

    rightClick(screen.getByTestId('row'));

    expect(screen.queryByText('content')).not.toBeInTheDocument();
  });

  it('works the same for an overlay opened by a button click, including a right-click on that button', () => {
    render(<Harness initiallyOpen={false} />);
    fireEvent.click(screen.getByText('anchor'));
    expect(screen.getByText('content')).toBeInTheDocument();

    const event = rightClick(screen.getByText('anchor'));

    expect(event.defaultPrevented).toBe(true);
    expect(screen.queryByText('content')).not.toBeInTheDocument();
  });

  it('a later right-click, with nothing open, reaches handlers and the platform normally', () => {
    render(<Harness />);
    rightClick(document.body);

    const event = rightClick(screen.getByTestId('row'));

    expect(event.defaultPrevented).toBe(false);
    // The row's own handler ran (it opens the overlay): the correct menu opens normally.
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('leaves a text field inside the overlay its native menu, and respects dismissible and the opt-out', () => {
    const { unmount } = render(<Harness />);
    expect(rightClick(screen.getByLabelText('field')).defaultPrevented).toBe(false);
    expect(screen.getByText('content')).toBeInTheDocument();
    unmount();

    const notDismissible = render(<Harness dismissible={false} />);
    expect(rightClick(document.body).defaultPrevented).toBe(false);
    expect(screen.getByText('content')).toBeInTheDocument();
    notDismissible.unmount();

    render(<Harness dismissOnContextMenu={false} />);
    expect(rightClick(document.body).defaultPrevented).toBe(false);
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('preserves the native text-field menu inside a nested portalled overlay', () => {
    const closeParent = vi.fn();
    const closeChild = vi.fn();
    function Nested() {
      const [childOpen, setChildOpen] = useState(false);
      return (
        <Overlay position="centered" open onClose={closeParent}>
          <button onClick={() => setChildOpen(true)}>Open child</button>
          <Overlay position="centered" open={childOpen} onClose={closeChild}>
            <textarea aria-label="Nested text" readOnly value="Licence" />
          </Overlay>
        </Overlay>
      );
    }
    render(<Nested />);
    fireEvent.click(screen.getByText('Open child'));
    expect(rightClick(screen.getByLabelText('Nested text')).defaultPrevented).toBe(false);
    expect(closeParent).not.toHaveBeenCalled();
    expect(closeChild).not.toHaveBeenCalled();

    // Only the top layer may consume the same right-click.
    expect(rightClick(document.body).defaultPrevented).toBe(true);
    expect(closeChild).toHaveBeenCalledTimes(1);
    expect(closeParent).not.toHaveBeenCalled();
  });

  it('does not let an older backdrop or Escape dismiss a parent behind a non-dismissible child', () => {
    const closeParent = vi.fn();
    const closeChild = vi.fn();
    function Nested() {
      const [child, setChild] = useState(false);
      return <Overlay position="centered" open onClose={closeParent}>
        <button onClick={() => setChild(true)}>Open blocking child</button>
        <Overlay position="centered" open={child} dismissible={false} modal onClose={closeChild}>
          <button>Blocking child</button>
        </Overlay>
      </Overlay>;
    }
    render(<Nested />);
    fireEvent.click(screen.getByText('Open blocking child'));
    const parentBackdrop = screen.getByText('Open blocking child').closest('.overlay')!.querySelector('.overlay__backdrop')!;
    fireEvent.click(parentBackdrop);
    fireEvent.keyDown(screen.getByText('Blocking child'), { key: 'Escape' });
    rightClick(document.body);
    expect(closeParent).not.toHaveBeenCalled();
    expect(closeChild).not.toHaveBeenCalled();
  });

  it('adds no listener while nothing is open', () => {
    render(<Harness initiallyOpen={false} />);
    expect(rightClick(document.body).defaultPrevented).toBe(false);
  });
});


describe('Overlay — layer and editor-scope lifecycle', () => {
  it.each([false, true])('uses the centred modal opening return scope, respecting explicit null (%s)', explicitNull => {
    function Fixture() {
      const [open, setOpen] = useState(false);
      const nullReturn = useRef<HTMLElement>(null);
      return <>
        <div data-overlay-focus-scope="" data-testid="editor-scope">
          <div role="textbox" contentEditable suppressContentEditableWarning tabIndex={0}
            onKeyDown={event => { if (event.key === 'Enter') setOpen(true); }}>Editor</div>
        </div>
        <Overlay position="centered" modal open={open} onClose={() => setOpen(false)}
          returnFocusRef={explicitNull ? nullReturn : undefined}>
          <button>Viewer control</button>
        </Overlay>
      </>;
    }
    render(<Fixture />);
    const editor = screen.getByRole('textbox');
    editor.focus();
    fireEvent.keyDown(editor, { key: 'Enter' });
    const control = screen.getByText('Viewer control');
    const scope = screen.getByTestId('editor-scope');
    expect(overlayFocusScopeForTarget(control)).toBe(explicitNull ? null : scope);
    expect(hasOwnedOverlayFocusScope(scope)).toBe(!explicitNull);
    fireEvent.keyDown(control, { key: 'Escape' });
    expect(hasOwnedOverlayFocusScope(scope)).toBe(false);
    expect(control.isConnected).toBe(false);
  });


  it('keeps the opening editor scope across geometry retargeting and releases both lifetimes on close', () => {
    function Fixture() {
      const first = useRef<HTMLButtonElement>(null);
      const second = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      const [retargeted, setRetargeted] = useState(false);
      return <>
        <div data-overlay-focus-scope="" data-testid="first-scope">
          <button ref={first} onClick={() => setOpen(true)}>Open owned menu</button>
        </div>
        <div data-overlay-focus-scope="" data-testid="second-scope">
          <button ref={second}>Other scope</button>
        </div>
        <Overlay open={open} anchorRef={retargeted ? second : first} onClose={() => setOpen(false)}>
          <Menu><button onClick={() => setRetargeted(true)}>Retarget menu</button></Menu>
        </Overlay>
      </>;
    }
    render(<Fixture />);
    const first = screen.getByTestId('first-scope');
    const second = screen.getByTestId('second-scope');
    fireEvent.click(screen.getByText('Open owned menu'));
    const menu = screen.getByRole('menu');
    expect(hasOpenOverlay()).toBe(true);
    expect(overlayFocusScopeForTarget(menu)).toBe(first);
    expect(hasOwnedOverlayFocusScope(first)).toBe(true);
    fireEvent.click(screen.getByText('Retarget menu'));
    expect(screen.getByRole('menu')).toBe(menu);
    expect(overlayFocusScopeForTarget(menu)).toBe(first);
    expect(hasOwnedOverlayFocusScope(second)).toBe(false);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(menu.isConnected).toBe(false);
    expect(hasOpenOverlay()).toBe(false);
    expect(hasOwnedOverlayFocusScope(first)).toBe(false);
    expect(hasOwnedOverlayFocusScope(second)).toBe(false);
  });
});

describe('Overlay — stable opening interaction ownership', () => {
  function RetargetingMenu({ initiallyOwned, onParentClose, onChildClose }: {
    initiallyOwned: boolean;
    onParentClose: () => void;
    onChildClose: () => void;
  }) {
    const [parentOpen, setParentOpen] = useState(true);
    const [childOpen, setChildOpen] = useState(false);
    const [ownedAnchor, setOwnedAnchor] = useState(initiallyOwned);
    const outsideAnchor = useRef<HTMLButtonElement>(null);
    const insideAnchor = useRef<HTMLButtonElement>(null);
    return <>
      <button ref={outsideAnchor}>Root trigger</button>
      <button>Next control</button>
      <Overlay open={parentOpen} anchorRef={outsideAnchor} onClose={() => {
        onParentClose();
        setParentOpen(false);
      }}>
        <Menu>
          <button ref={insideAnchor} onClick={() => setChildOpen(true)}>Open child</button>
          <Overlay open={childOpen} anchorRef={ownedAnchor ? insideAnchor : outsideAnchor}
            backdrop={false} onClose={() => { onChildClose(); setChildOpen(false); }}>
            <Menu>
              <button onClick={() => setOwnedAnchor(value => !value)}>Change geometry anchor</button>
            </Menu>
          </Overlay>
        </Menu>
      </Overlay>
    </>;
  }

  function openAndRetarget(initiallyOwned: boolean) {
    const onParentClose = vi.fn(), onChildClose = vi.fn();
    render(<RetargetingMenu initiallyOwned={initiallyOwned}
      onParentClose={onParentClose} onChildClose={onChildClose} />);
    const trigger = screen.getByText('Open child');
    fireEvent.click(trigger);
    const childAction = screen.getByText('Change geometry anchor');
    const childMenu = childAction.closest<HTMLElement>('[role="menu"]')!;
    const parentBackdrop = trigger.closest('.overlay')!.querySelector('.overlay__backdrop')!;
    fireEvent.click(childAction);
    // Positioning inputs changed without closing or replacing this menu.
    expect(screen.getByText('Change geometry anchor')).toBe(childAction);
    expect(childMenu.isConnected).toBe(true);
    return { onParentClose, onChildClose, childMenu, parentBackdrop };
  }

  it('retains the shared parent backdrop when an owned child changes geometry anchor', () => {
    const { onParentClose, onChildClose, parentBackdrop } = openAndRetarget(true);
    fireEvent.click(parentBackdrop);
    expect(onParentClose).toHaveBeenCalledTimes(1);
    expect(onChildClose).not.toHaveBeenCalled();
    expect(screen.queryByText('Change geometry anchor')).toBeNull();
    expect(screen.queryByText('Open child')).toBeNull();
  });

  it('does not grant an independent child the parent backdrop by moving its geometry anchor', () => {
    const { onParentClose, onChildClose, childMenu, parentBackdrop } = openAndRetarget(false);
    fireEvent.click(parentBackdrop);
    expect(onParentClose).not.toHaveBeenCalled();
    expect(onChildClose).not.toHaveBeenCalled();
    expect(childMenu.isConnected).toBe(true);
    fireEvent.keyDown(childMenu, { key: 'Escape' });
    expect(onChildClose).toHaveBeenCalledTimes(1);
    expect(onParentClose).not.toHaveBeenCalled();
    expect(screen.queryByText('Change geometry anchor')).toBeNull();
    fireEvent.click(parentBackdrop);
    expect(onParentClose).toHaveBeenCalledTimes(1);
  });

  it('exits the original owned menu chain on Tab after an anchor change', () => {
    const { onParentClose, onChildClose, childMenu } = openAndRetarget(true);
    childMenu.focus();
    fireEvent.keyDown(childMenu, { key: 'Tab' });
    expect(onChildClose).toHaveBeenCalledTimes(1);
    expect(onParentClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByText('Next control'));
  });
});

describe('Overlay — focus is handed back by how it was dismissed', () => {
  function Harness({ returnToInput = false }: { returnToInput?: boolean }) {
    const [open, setOpen] = useState(true);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    return (
      <>
        <button ref={buttonRef}>trigger</button>
        <input ref={inputRef} aria-label="field" />
        <Overlay
          open={open}
          onClose={() => setOpen(false)}
          anchorRef={buttonRef}
          returnFocusRef={returnToInput ? inputRef : undefined}
        >
          <div>content</div>
        </Overlay>
      </>
    );
  }

  it('opened and closed from the keyboard, focus goes back to the trigger (keyboard focus stays correct)', () => {
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    render(<Harness />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('trigger')).toHaveFocus();
  });

  it('does not steal a newer focus owner during keyboard dismissal', () => {
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    render(<Harness />);
    const field = screen.getByLabelText('field');
    field.focus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('content')).toBeNull();
    expect(field).toHaveFocus();
  });

  it('does not refocus an already-focused explicit text return target', () => {
    fireEvent.pointerDown(document.body);
    render(<Harness returnToInput />);
    const field = screen.getByLabelText('field');
    field.focus();
    const focus = vi.spyOn(field, 'focus');
    try {
      const backdrop = document.querySelector('.overlay__backdrop')!;
      fireEvent.pointerDown(backdrop);
      fireEvent.click(backdrop);
      expect(field).toHaveFocus();
      expect(focus).not.toHaveBeenCalled();
    } finally { focus.mockRestore(); }
  });

  it('opened with the mouse, Escape does not push focus onto the trigger (no ring around a button that was only clicked)', () => {
    fireEvent.pointerDown(document.body);
    render(<Harness />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('trigger')).not.toHaveFocus();
  });

  it('a click outside does not push focus onto the trigger (no ring from a pointer dismissal)', () => {
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    render(<Harness />);
    const backdrop = document.querySelector('.overlay__backdrop')!;
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.getByText('trigger')).not.toHaveFocus();
  });

  it('a right-click dismissal does not push focus onto the trigger either', () => {
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    render(<Harness />);
    fireEvent.contextMenu(document.body);
    expect(screen.getByText('trigger')).not.toHaveFocus();
  });

  it('a pointer dismissal still returns focus to a text field that asked for it', () => {
    fireEvent.pointerDown(document.body);
    render(<Harness returnToInput />);
    const backdrop = document.querySelector('.overlay__backdrop')!;
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.getByLabelText('field')).toHaveFocus();
  });

  it('opened from the keyboard, a pointer press and then Escape still restores focus (the last input is the keyboard)', () => {
    fireEvent.keyDown(document, { key: 'Enter' });
    render(<Harness />);
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('trigger')).toHaveFocus();
  });
});

describe('Overlay dragRegion', () => {
  afterEach(cleanup);

  function mountOverlay(props: { dragRegion?: boolean; backdrop?: false | 'transparent' | 'tinted' }) {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    render(
      <Overlay open onClose={() => {}} anchorRef={{ current: anchor }} {...props}>
        <button type="button">Overlay action</button>
      </Overlay>
    );
  }

  it('is on by default: the shared drag strip sits inside the backdrop, not in the surface', () => {
    mountOverlay({ backdrop: 'tinted' });
    const strips = document.querySelectorAll('[data-tauri-drag-region]');
    expect(strips).toHaveLength(1);
    expect(strips[0]!.classList.contains('tauri-drag-strip')).toBe(true);
    expect(strips[0]!.parentElement).toBe(document.querySelector('.overlay__backdrop'));
    expect(document.querySelector('.overlay__surface [data-tauri-drag-region]')).toBeNull();
  });

  it('covers a transparent backdrop too (menus and popovers cover the app as well)', () => {
    mountOverlay({ backdrop: 'transparent' });
    expect(document.querySelectorAll('.overlay__backdrop > [data-tauri-drag-region]')).toHaveLength(1);
  });

  it('can be switched off', () => {
    mountOverlay({ backdrop: 'tinted', dragRegion: false });
    expect(document.querySelector('[data-tauri-drag-region]')).toBeNull();
  });

  it('renders no strip without a backdrop to hold it', () => {
    mountOverlay({ backdrop: false });
    expect(document.querySelector('[data-tauri-drag-region]')).toBeNull();
  });

  it('keeps the overlay content outside the drag region', () => {
    mountOverlay({ backdrop: 'tinted' });
    expect(screen.getByText('Overlay action').closest('[data-tauri-drag-region]')).toBeNull();
  });
});

describe('Overlay — the window drag region', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function setup() {
    const onClose = vi.fn();
    render(
      <>
        <header data-testid="topbar" data-tauri-drag-region>
          <button type="button">Other control</button>
        </header>
        <Harness onClose={onClose} />
      </>
    );
    const backdrop = document.body.querySelector('.overlay__backdrop') as HTMLElement;
    const strip = backdrop.querySelector('[data-tauri-drag-region]') as HTMLElement;
    const settle = () => act(() => void vi.advanceTimersByTime(1000));
    return { onClose, backdrop, strip, settle };
  }

  it('a stationary drag-region click dismisses immediately', () => {
    const { onClose, strip } = setup();

    fireEvent.pointerDown(strip, { screenX: 10, screenY: 10 });
    fireEvent.click(strip, { detail: 1, screenX: 10, screenY: 10 });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.overlay')).toBeNull();
  });

  it('dismisses on the first click and leaves the next titlebar click to the host', () => {
    const { onClose, strip, settle } = setup();

    fireEvent.pointerDown(strip, { screenX: 10, screenY: 10 });
    fireEvent.click(strip, { detail: 1, screenX: 10, screenY: 10 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.overlay')).toBeNull();

    const topbar = screen.getByTestId('topbar');
    const nativePress = vi.fn();
    document.addEventListener('mousedown', nativePress, { once: true });
    expect(fireEvent.pointerDown(topbar, { screenX: 10, screenY: 10 })).toBe(true);
    expect(fireEvent.mouseDown(topbar, { detail: 2, clientX: 10, clientY: 10 })).toBe(true);
    expect(fireEvent.mouseUp(topbar, { detail: 2, clientX: 10, clientY: 10 })).toBe(true);
    expect(fireEvent.doubleClick(topbar)).toBe(true);
    expect(nativePress).toHaveBeenCalledTimes(1);
    expect(nativePress.mock.calls[0]![0].detail).toBe(2);
    settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a drag does not dismiss, whether or not a click ends it', () => {
    const { onClose, backdrop, strip, settle } = setup();

    fireEvent.pointerDown(strip, { screenX: 10, screenY: 10 });
    settle();
    expect(onClose).not.toHaveBeenCalled();

    // The click ending a drag: the pointer (and window) moved, and it may land on the backdrop.
    fireEvent.pointerDown(strip, { screenX: 10, screenY: 10 });
    fireEvent.click(backdrop, { screenX: 80, screenY: 40 });
    settle();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves no delayed dismissal after closing and reopening', () => {
    const { onClose, strip, settle } = setup();

    fireEvent.pointerDown(strip, { screenX: 1, screenY: 1 });
    fireEvent.click(strip, { screenX: 1, screenY: 1 });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('overlay-anchor'));
    expect(document.querySelector('.overlay')).not.toBeNull();
    settle();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.overlay')).not.toBeNull();
  });

  it('an ordinary backdrop click dismisses immediately', () => {
    const { onClose, backdrop } = setup();

    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('an ignored drag does not delay the next ordinary backdrop click', () => {
    const { onClose, backdrop, strip } = setup();

    fireEvent.pointerDown(strip, { screenX: 1, screenY: 1 });
    fireEvent.click(backdrop, { screenX: 80, screenY: 40 });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves the native press and click events on the drag region untouched, so Tauri can still drag and maximise', () => {
    const { strip } = setup();

    // fireEvent returns false when a listener called preventDefault.
    expect(fireEvent.pointerDown(strip)).toBe(true);
    expect(fireEvent.mouseDown(strip)).toBe(true);
    expect(fireEvent.click(strip)).toBe(true);
    expect(fireEvent.doubleClick(strip)).toBe(true);
  });

  it('does not close when the overlay content is pressed and clicked', () => {
    const { onClose } = setup();
    const action = screen.getByText('Overlay action');

    fireEvent.pointerDown(action);
    fireEvent.click(action);

    expect(onClose).not.toHaveBeenCalled();
  });


  it('a non-dismissible overlay ignores a drag-region click', () => {
    cleanup();
    const onClose = vi.fn();
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    render(
      <Overlay open onClose={onClose} anchorRef={{ current: anchor }} dismissible={false}>
        <button type="button">Locked</button>
      </Overlay>
    );
    const strip = document.querySelector('.overlay__backdrop [data-tauri-drag-region]') as HTMLElement;

    fireEvent.pointerDown(strip);
    fireEvent.click(strip);
    act(() => void vi.advanceTimersByTime(1000));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape', () => {
    const { onClose } = setup();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is portalled to document.body, so a press on the underlying top bar hits the backdrop, not the top bar', () => {
    const { backdrop } = setup();

    expect(backdrop.closest('.overlay')!.parentElement).toBe(document.body);
    expect(screen.getByTestId('topbar').contains(backdrop)).toBe(false);
  });
});

describe('block menu return focus is independent of placement', () => {
  it.each([
    ['button', 'pointer'], ['point', 'pointer'], ['button', 'keyboard'], ['point', 'keyboard'],
  ] as const)('uses the %s placement and %s opening modality when an action retires the trigger', (trigger, modality) => {
    function Harness() {
      const editor = useRef<HTMLDivElement>(null);
      const [anchor, setAnchor] = useState<BlockMenuAnchor | null>(null);
      const [showTrigger, setShowTrigger] = useState(true);
      return <>
        <div ref={editor} contentEditable suppressContentEditableWarning tabIndex={0} data-testid="editor-target">Selected content</div>
        {showTrigger && <button onClick={event => setAnchor({
          current: event.currentTarget, returnTarget: editor.current!,
          ...(trigger === 'point' ? { point: { x: 72, y: 84 } } : {}),
        })}>Open block menu</button>}
        <BlockMenuOverlay anchor={anchor} onClose={() => setAnchor(null)}>
          <Menu><button onClick={() => { setShowTrigger(false); setAnchor(null); }}>Apply action</button></Menu>
        </BlockMenuOverlay>
      </>;
    }
    render(<Harness />);
    const editor = screen.getByTestId('editor-target');
    const focus = vi.spyOn(editor, 'focus');
    try {
      const button = screen.getByRole('button', { name: 'Open block menu' });
      if (modality === 'pointer') fireEvent.pointerDown(button);
      else { button.focus(); fireEvent.keyDown(button, { key: 'Enter' }); }
      fireEvent.click(button);
      expect(screen.getByRole('menu')).toHaveFocus();
      const apply = screen.getByRole('button', { name: 'Apply action' });
      if (modality === 'pointer') fireEvent.pointerDown(apply);
      else fireEvent.keyDown(apply, { key: 'Enter' });
      fireEvent.click(apply);
      expect(screen.queryByRole('menu')).toBeNull();
      expect(button.isConnected).toBe(false);
      if (modality === 'keyboard') {
        expect(editor).toHaveFocus();
        expect(focus).toHaveBeenCalledTimes(1);
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      } else {
        expect(editor).not.toHaveFocus();
        expect(focus).not.toHaveBeenCalled();
      }
    } finally { focus.mockRestore(); }
  });
});
