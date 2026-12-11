// @vitest-environment jsdom

import { useRef, useState } from 'react';
import {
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

import { Dialog } from './Dialog';
import { Confirmation } from '../confirmation/Confirmation';
import { flushSync } from 'react-dom';
import type { OverlayBackdrop } from '../overlay/Overlay.types';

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
  size?: 'small' | 'medium' | 'large';
  backdrop?: OverlayBackdrop;
  animate?: boolean;
  onClose?: () => void;
};

function Harness({
  initialOpen = true,
  size,
  backdrop,
  animate,
  onClose,
}: HarnessProps) {
  const [open, setOpen] = useState(initialOpen);
  const returnFocusRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={returnFocusRef}
        type="button"
        data-testid="return-focus-target"
      >
        Open dialog
      </button>

      <Dialog
        open={open}
        size={size}
        backdrop={backdrop}
        animate={animate}
        returnFocusRef={returnFocusRef}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
      >
        <button type="button">Dialog action</button>
      </Dialog>
    </>
  );
}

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

describe('Dialog', () => {
  it('does not render when open={false}', () => {
    render(<Harness initialOpen={false} />);

    expect(screen.queryByText('Dialog action')).toBeNull();
    expect(document.body.querySelector('.overlay')).toBeNull();
  });

  it('renders children when open', () => {
    const { container } = render(<Harness />);

    expect(screen.getByText('Dialog action')).not.toBeNull();
    expect(container.querySelector('.overlay')).toBeNull();
    expect(document.body.querySelector('.overlay')).not.toBeNull();
  });

  it('uses centered positioning', async () => {
    render(<Harness />);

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

  it('uses tinted backdrop by default', () => {
    render(<Harness />);

    const backdrop = document.body.querySelector(
      '.overlay__backdrop'
    ) as HTMLDivElement;

    expect(backdrop).not.toBeNull();
    expect(backdrop.classList.contains('overlay__backdrop--tinted')).toBe(true);
  });

  it('allows explicit backdrop override', () => {
    render(<Harness backdrop={false} />);

    expect(document.body.querySelector('.overlay__backdrop')).toBeNull();
    expect(screen.getByText('Dialog action')).not.toBeNull();
  });

  it('calls onClose when the backdrop is clicked', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    const backdrop = document.body.querySelector(
      '.overlay__backdrop'
    ) as HTMLDivElement;

    fireEvent.click(backdrop);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Dialog action')).toBeNull();
  });

  it('closes when Escape is pressed', () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Dialog action')).toBeNull();
  });

  it('restores focus to returnFocusRef when the dialog closes', async () => {
    render(<Harness />);

    const trigger = screen.getByTestId('return-focus-target');
    const dialogAction = screen.getByText('Dialog action');

    dialogAction.focus();
    expect(document.activeElement).toBe(dialogAction);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it('applies size classes', () => {
    render(<Harness size="large" />);

    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    expect(content.classList.contains('dialog')).toBe(true);
    expect(content.classList.contains('dialog--large')).toBe(true);
  });

  it('omits animation classes when animate={false}', () => {
    render(<Harness animate={false} />);

    const content = document.body.querySelector(
      '.overlay__content'
    ) as HTMLDivElement;

    expect(content.classList.contains('overlay__content--animated')).toBe(
      false
    );
    expect(content.classList.contains('overlay__content--center')).toBe(false);
  });
  it('opens pointer confirmations on a neutral surface and Return invokes the declared default exactly once', () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    function Example() {
      const [open, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Open confirmation</button>
        <Dialog open={open} onClose={cancel}>
          <button onClick={cancel}>Cancel</button>
          <button data-overlay-default-action="" onClick={confirm}>Confirm</button>
        </Dialog></>;
    }
    render(<Example />);
    const opener = screen.getByText('Open confirmation');
    fireEvent.pointerDown(opener);
    fireEvent.click(opener);
    const surface = screen.getByRole('dialog');
    expect(document.activeElement).toBe(surface);
    fireEvent.keyDown(surface, { key: 'Enter', repeat: true });
    fireEvent.keyDown(surface, { key: 'Enter', isComposing: true });
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.keyDown(surface, { key: 'Enter' });
    expect(confirm).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(surface, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('Cancel'));
    fireEvent.keyDown(screen.getByText('Cancel'), { key: 'Enter' });
    expect(confirm).toHaveBeenCalledTimes(1); // native button activation is not a synthetic keydown
    fireEvent.click(screen.getByText('Cancel'));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('contains Tab and Shift+Tab, skips disabled controls and restores attempted background focus', () => {
    render(<><button>Background</button><Dialog open onClose={vi.fn()}>
      <button>First</button><button disabled>Disabled</button>
      <div hidden><button>Hidden</button></div><input aria-label="Last" />
    </Dialog></>);
    const first = screen.getByText('First');
    const last = screen.getByLabelText('Last');
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab' });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    screen.getByText('Background').focus();
    expect(document.activeElement).toBe(last);
  });

  it('honours a declared sequential scope without blocking pointer interaction elsewhere in the dialog', () => {
    render(<Dialog open onClose={vi.fn()}>
      <div data-overlay-tab-scope=""><button>Section one</button><button>Section two</button></div>
      <input aria-label="Content field" />
    </Dialog>);
    const first = screen.getByText('Section one');
    const second = screen.getByText('Section two');
    const field = screen.getByLabelText('Content field');
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(second);
    field.focus();
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
  });

  it('does not invoke a disabled default or a parent default from a nested dialog', () => {
    const parentAction = vi.fn();
    const childAction = vi.fn();
    function Nested() {
      const [child, setChild] = useState(false);
      return <Dialog open onClose={vi.fn()}>
        <button onClick={() => setChild(true)}>Open child</button>
        <button data-overlay-default-action="" onClick={parentAction}>Parent confirm</button>
        <Dialog open={child} onClose={() => setChild(false)}>
          <button data-overlay-default-action="" disabled onClick={childAction}>Child confirm</button>
        </Dialog>
      </Dialog>;
    }
    render(<Nested />);
    const trigger = screen.getByText('Open child');
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);
    const child = screen.getByText('Child confirm').closest('[role="dialog"]')!;
    expect(document.activeElement).toBe(child);
    fireEvent.keyDown(child, { key: 'Enter' });
    expect(childAction).not.toHaveBeenCalled();
    expect(parentAction).not.toHaveBeenCalled();
  });

  it('returns to the surviving parent dialog after a nested dialog closes without an explicit return ref', () => {
    function Nested() {
      const [child, setChild] = useState(false);
      return <Dialog open onClose={vi.fn()}>
        <button onClick={() => setChild(true)}>Open nested dialog</button>
        <Dialog open={child} onClose={() => setChild(false)}><button>Nested action</button></Dialog>
      </Dialog>;
    }
    render(<Nested />);
    const trigger = screen.getByText('Open nested dialog');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const child = screen.getByText('Nested action');
    child.focus();
    fireEvent.keyDown(child, { key: 'Escape' });
    expect(screen.queryByText('Nested action')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('restores an opening control when a keyboard-opened modal unmounts', async () => {
    function Example() {
      const [open, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Open</button>
        {open && <Dialog open onClose={() => setOpen(false)}><button>Dismiss</button></Dialog>}
      </>;
    }
    render(<Example />);
    const trigger = screen.getByText('Open');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const dismiss = screen.getByText('Dismiss');
    dismiss.focus();
    fireEvent.keyDown(dismiss, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
  it('a real Confirmation declares the primary keyboard default and respects an explicit no-default warning', () => {
    const onConfirm = vi.fn(), onCancel = vi.fn();
    fireEvent.keyDown(document, { key: 'Enter' });
    const view = render(<Dialog open onClose={onCancel}>
      <Confirmation title="Delete permanently?" confirmLabel="Delete" onConfirm={onConfirm} onCancel={onCancel} />
    </Dialog>);
    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    const confirmationSurface = screen.getByRole('dialog');
    expect(document.activeElement).toBe(confirmationSurface);
    expect(deleteButton.getAttribute('data-overlay-default-action')).toBe('');
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.keyDown(confirmationSurface, { key: 'Enter' });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    onConfirm.mockClear();
    view.unmount();
    fireEvent.keyDown(document, { key: 'Enter' });
    render(<Dialog open onClose={onCancel}>
      <Confirmation title="Read this warning" confirmLabel="Continue" defaultAction="none" onConfirm={onConfirm} onCancel={onCancel} />
    </Dialog>);
    const surface = screen.getByRole('dialog');
    expect(document.activeElement).toBe(surface);
    fireEvent.keyDown(surface, { key: 'Enter' });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('keeps the initial autofocus of a child dialog mounted while the parent is open', () => {
    function Nested() {
      const [child, setChild] = useState(false);
      return <Dialog open onClose={vi.fn()}>
        <button onClick={() => setChild(true)}>Open form</button>
        <Dialog open={child} onClose={() => setChild(false)}>
          <input autoFocus aria-label="Child name" />
        </Dialog>
      </Dialog>;
    }
    render(<Nested />);
    fireEvent.click(screen.getByText('Open form'));
    expect(document.activeElement).toBe(screen.getByLabelText('Child name'));
  });

  it('does not replay a key that opens a new dialog as the new dialog default', () => {
    const confirm = vi.fn();
    function Nested() {
      const [child, setChild] = useState(false);
      return <Dialog open onClose={vi.fn()}>
        <button onKeyDown={(event) => {
          if (event.key === 'Enter') flushSync(() => setChild(true));
        }}>Open warning</button>
        <Dialog open={child} onClose={() => setChild(false)}>
          <Confirmation title="Warning" confirmLabel="Confirm" onConfirm={confirm} onCancel={() => setChild(false)} />
        </Dialog>
      </Dialog>;
    }
    render(<Nested />);
    const trigger = screen.getByText('Open warning');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByText('Warning')).toBeDefined();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('recovers focus after the active control is removed, without dispatching a background key', () => {
    const backgroundKey = vi.fn();
    const view = render(<><button onKeyDown={backgroundKey}>Background</button><Dialog open onClose={vi.fn()}>
      <button>Temporary</button><button>Remaining</button>
    </Dialog></>);
    screen.getByText('Temporary').focus();
    view.rerender(<><button onKeyDown={backgroundKey}>Background</button><Dialog open onClose={vi.fn()}>
      <button>Remaining</button>
    </Dialog></>);
    fireEvent.keyDown(screen.getByText('Background'), { key: 'Tab' });
    expect(backgroundKey).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByText('Remaining'));
  });
  it('suspends background interaction across nested modals and restores only inert attributes it owns', () => {
    const existing = document.createElement('div');
    existing.setAttribute('inert', '');
    document.body.appendChild(existing);
    function Nested() {
      const [parent, setParent] = useState(false);
      const [child, setChild] = useState(false);
      return <>
        <button onClick={() => setParent(true)}>Open parent</button>
        <Dialog open={parent} onClose={() => setParent(false)}>
          <button onClick={() => setChild(true)}>Open child</button>
          <Dialog open={child} onClose={() => setChild(false)}><input aria-label="Child field" autoFocus /></Dialog>
        </Dialog>
      </>;
    }
    const view = render(<Nested />);
    const trigger = screen.getByText('Open parent');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    expect(view.container.hasAttribute('inert')).toBe(true);
    const childTrigger = screen.getByText('Open child');
    const parentSurface = childTrigger.closest('.overlay')!;
    childTrigger.focus();
    fireEvent.click(childTrigger);
    const input = screen.getByLabelText('Child field');
    expect(document.activeElement).toBe(input);
    expect(parentSurface.hasAttribute('inert')).toBe(true);
    expect(input.closest('[inert]')).toBeNull();
    expect(input.dispatchEvent(new InputEvent('beforeinput', {
      bubbles: true, cancelable: true, inputType: 'insertText', data: 'x',
    }))).toBe(true);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(parentSurface.hasAttribute('inert')).toBe(false);
    expect(view.container.hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(childTrigger, { key: 'Escape' });
    expect(view.container.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(trigger);
    expect(existing.hasAttribute('inert')).toBe(true);
    existing.remove();
  });
  it('starts neutral on keyboard opening and traverses from a declared current navigation row in both directions', () => {
    fireEvent.keyDown(document, { key: 'Enter' });
    render(<Dialog open onClose={vi.fn()}>
      <div data-overlay-tab-scope="">
        <button>First</button>
        <button data-overlay-tab-origin="">Current</button>
        <button>Next</button>
      </div>
      <button>Content</button>
    </Dialog>);
    const surface = screen.getByRole('dialog');
    const current = screen.getByText('Current');
    expect(document.activeElement).toBe(surface);
    fireEvent.keyDown(surface, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('Next'));
    fireEvent.keyDown(screen.getByText('Next'), { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(current);
    fireEvent.keyDown(current, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('Next'));
    surface.focus();
    fireEvent.keyDown(surface, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText('First'));
  });
});
