// @vitest-environment jsdom

import { useRef, useState } from 'react';
import '@testing-library/jest-dom/vitest';
import { Tabs, Tab } from '@components/tabs/Tabs';
import { Entry } from '@components/entry/Entry';
import { Button } from '@components/button/Button';
import { Input } from '@components/input/Input';
import { EditableText } from '@components/editable-text/EditableText';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { NavigationRows } from '@shared/interaction/rowNavigation';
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
import { Overlay } from '../overlay/Overlay';
import { Menu } from '../menu/Menu';
import { Confirmation } from '../confirmation/Confirmation';
import { createPortal, flushSync } from 'react-dom';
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

  it('applies sequential caret placement during contained Tab and Shift+Tab', async () => {
    render(<Dialog open onClose={vi.fn()}>
      <button>First</button>
      <Input aria-label="Name" defaultValue="Project" />
      <EditableText value="Title" onCommit={vi.fn()} />
      <button>Last</button>
    </Dialog>);
    const first = screen.getByText('First');
    const input = screen.getByLabelText('Name') as HTMLInputElement;
    const editable = screen.getByText('Title');
    first.focus();
    input.setSelectionRange(0, 0);
    fireEvent.keyDown(first, { key: 'Tab' });
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(input.value.length);
    expect(input.selectionEnd).toBe(input.value.length);
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(document.activeElement).toBe(editable);
    await waitFor(() => expect(window.getSelection()?.anchorOffset).toBe('Title'.length));
    expect(window.getSelection()?.anchorNode).toBe(editable.firstChild);
    input.setSelectionRange(0, 0);
    fireEvent.keyDown(editable, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(input.value.length);
    expect(input.selectionEnd).toBe(input.value.length);
    fireEvent.keyUp(input, { key: 'Tab' });
  });

  it('includes controls across sections in DOM order and keeps pointer focus available', () => {
    render(<Dialog open onClose={vi.fn()}>
      <div><button>Section one</button><button>Section two</button></div>
      <input aria-label="Content field" />
    </Dialog>);
    const first = screen.getByText('Section one');
    const second = screen.getByText('Section two');
    const field = screen.getByLabelText('Content field');
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'Tab' });
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(field);
    field.focus();
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(second);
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

  it('recovers a removed focused control to the next surviving neighbour, then previous, then surface', async () => {
    function Controls({ items }: { items: string[] }) {
      return <Dialog open onClose={vi.fn()}>{items.map(id => <button key={id}>{id}</button>)}</Dialog>;
    }
    const view = render(<Controls items={['First', 'Second', 'Third', 'Last']} />);
    const surface = screen.getByRole('dialog');
    screen.getByText('Second').focus();
    view.rerender(<Controls items={['First', 'Third', 'Last']} />);
    await waitFor(() => expect(screen.getByText('Third')).toHaveFocus());
    screen.getByText('Last').focus();
    view.rerender(<Controls items={['First', 'Third']} />);
    await waitFor(() => expect(screen.getByText('Third')).toHaveFocus());
    view.rerender(<Controls items={[]} />);
    await waitFor(() => expect(surface).toHaveFocus());
  });

  it('recovers the same logical tab when its DOM node is replaced, then a surviving neighbour', async () => {
    const change = vi.fn();
    function Content({ generation, ids }: { generation: number; ids: string[] }) {
      return <Dialog open onClose={vi.fn()}>
        <Tabs value="a" onValueChange={change}>
          {ids.map(id => <Tab key={id === 'b' ? `b-${generation}` : id} value={id}>{id}</Tab>)}
        </Tabs>
        <button>After tabs</button>
      </Dialog>;
    }
    const view = render(<Content generation={1} ids={['a', 'b', 'c']} />);
    const before = screen.getByRole('tab', { name: 'b' });
    before.focus();
    view.rerender(<Content generation={2} ids={['a', 'b', 'c']} />);
    const after = screen.getByRole('tab', { name: 'b' });
    expect(after).not.toBe(before);
    await waitFor(() => expect(after).toHaveFocus());
    expect(after).toHaveAttribute('aria-selected', 'false');
    view.rerender(<Content generation={2} ids={['a', 'c']} />);
    await waitFor(() => expect(screen.getByRole('tab', { name: 'c' })).toHaveFocus());
    view.rerender(<Content generation={2} ids={[]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'After tabs' })).toHaveFocus());
    expect(change).not.toHaveBeenCalled();
  });

  it('recovers a removed nested action to its own row, and a removed row to its logical neighbour', async () => {
    const activate = vi.fn();
    function Rows({ ids, showAction }: { ids: string[]; showAction: boolean }) {
      const navigation = useRovingNavigation(ids, 'a', 'vertical', { rowControls: true });
      return <div {...navigation.groupProps}>
        <NavigationRows value={navigation.rowProps}>
          {ids.map(id => <Entry key={id} navigationId={id} onClick={activate} forceHover
            actions={showAction && <Button onClick={activate}>Action {id}</Button>}>{id}</Entry>)}
        </NavigationRows>
      </div>;
    }
    const viewFor = (ids: string[], showAction: boolean) => <Dialog open onClose={vi.fn()}>
      <Rows ids={ids} showAction={showAction} />
      <button>After rows</button>
    </Dialog>;
    const view = render(viewFor(['a', 'b', 'c'], true));
    const b = screen.getByRole('button', { name: 'b', exact: true });
    b.focus();
    screen.getByRole('button', { name: 'Action b' }).focus();
    view.rerender(viewFor(['a', 'b', 'c'], false));
    await waitFor(() => expect(b).toHaveFocus());
    view.rerender(viewFor(['a', 'b', 'c'], true));
    screen.getByRole('button', { name: 'Action b' }).focus();
    view.rerender(viewFor(['a', 'c'], true));
    await waitFor(() => expect(screen.getByRole('button', { name: 'c', exact: true })).toHaveFocus());
    expect(activate).not.toHaveBeenCalled();
  });

  it('recovers a disabled or hidden focused control without executing its action', async () => {
    const activate = vi.fn();
    function Controls({ disabled, hidden }: { disabled: boolean; hidden: boolean }) {
      return <Dialog open onClose={vi.fn()}>
        <button>Before</button>
        <button disabled={disabled} onClick={activate}>Middle</button>
        <div hidden={hidden}><button onClick={activate}>After</button></div>
      </Dialog>;
    }
    const view = render(<Controls disabled={false} hidden={false} />);
    screen.getByText('Middle').focus();
    view.rerender(<Controls disabled hidden={false} />);
    await waitFor(() => expect(screen.getByText('After')).toHaveFocus());
    view.rerender(<Controls disabled hidden />);
    await waitFor(() => expect(screen.getByText('Before')).toHaveFocus());
    expect(activate).not.toHaveBeenCalled();
  });

  it('does not advance twice on a stale background Tab while recovering a removed control', () => {
    const background = vi.fn();
    function Controls({ middle }: { middle: boolean }) {
      return <><button onKeyDown={background}>Background</button><Dialog open onClose={vi.fn()}>
        <button key="first">First</button>
        {middle && <button key="middle">Middle</button>}
        <button key="next">Next</button><button key="last">Last</button>
      </Dialog></>;
    }
    const view = render(<Controls middle />);
    screen.getByText('Middle').focus();
    view.rerender(<Controls middle={false} />);
    fireEvent.keyDown(screen.getByText('Background'), { key: 'Tab' });
    expect(screen.getByText('Next')).toHaveFocus();
    expect(background).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByText('Next'), { key: 'Tab' });
    expect(screen.getByText('Last')).toHaveFocus();
  });

  it('recovers the actually focused parent control rather than an eligible child’s older focus memory', () => {
    function Layers({ middle }: { middle: boolean }) {
      const anchor = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Parent">
        <button ref={anchor} onClick={() => setOpen(true)}>Open child</button>
        {middle && <button key="middle">Middle</button>}
        <button key="after">After</button>
        <Overlay open={open} anchorRef={anchor} onClose={() => setOpen(false)}>
          <input aria-label="Child input" autoFocus />
        </Overlay>
      </Dialog>;
    }
    const view = render(<Layers middle />);
    fireEvent.click(screen.getByText('Open child'));
    const child = screen.getByLabelText('Child input');
    expect(child).toHaveFocus();
    screen.getByText('Middle').focus();
    expect(screen.getByText('Middle')).toHaveFocus();
    view.rerender(<Layers middle={false} />);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(screen.getByText('After')).toHaveFocus();
    expect(child).toBeInTheDocument();
  });

  it('does not move a valid focused identity on reorder or steal a deliberate focus handoff', async () => {
    function Controls({ items }: { items: string[] }) {
      return <Dialog open onClose={vi.fn()}>{items.map(id => <button key={id}>{id}</button>)}</Dialog>;
    }
    const view = render(<Controls items={['First', 'Second', 'Third']} />);
    const second = screen.getByText('Second');
    second.focus();
    view.rerender(<Controls items={['Second', 'Third', 'First']} />);
    await waitFor(() => expect(second).toHaveFocus());
    expect(screen.getByText('Second')).toBe(second);
    view.rerender(<Controls items={['Third', 'First']} />);
    const first = screen.getByText('First');
    first.focus();
    // Flush the observer after the deliberate new focus, not before it.
    await Promise.resolve();
    expect(first).toHaveFocus();
    view.rerender(<Controls items={['First', 'Third', 'New']} />);
    await Promise.resolve();
    expect(first).toHaveFocus();
  });

  it('does not recover after deliberate blur and unrelated updates', async () => {
    function Controls({ middle }: { middle: boolean }) {
      return <Dialog open onClose={vi.fn()}>
        <button key="first">First</button>
        {middle && <button key="middle">Middle</button>}
        <button key="last">Last</button>
      </Dialog>;
    }
    const view = render(<Controls middle />);
    const middle = screen.getByText('Middle');
    middle.focus();
    middle.blur();
    await Promise.resolve();
    view.rerender(<Controls middle={false} />);
    await Promise.resolve();
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps newer modal focus when a suspended parent control is removed, then recovers on return', async () => {
    function Nested({ opener }: { opener: boolean }) {
      const [child, setChild] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Parent">
        <button key="before">Before</button>
        {opener && <button key="opener" onClick={() => setChild(true)}>Open child</button>}
        <button key="after">After</button>
        <Dialog open={child} onClose={() => setChild(false)} aria-label="Child">
          <input autoFocus aria-label="Child field" />
        </Dialog>
      </Dialog>;
    }
    const view = render(<Nested opener />);
    const opener = screen.getByText('Open child');
    opener.focus();
    fireEvent.keyDown(opener, { key: 'Enter' });
    fireEvent.click(opener);
    const field = screen.getByLabelText('Child field');
    expect(field).toHaveFocus();
    view.rerender(<Nested opener={false} />);
    await Promise.resolve();
    expect(field).toHaveFocus();
    fireEvent.keyDown(field, { key: 'Escape' });
    await waitFor(() => expect(screen.getByText('After')).toHaveFocus());
    expect(screen.queryByRole('dialog', { name: 'Child' })).toBeNull();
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

  it('places initially open transients in the untransformed modal outlet even when the anchor ref attaches later', () => {
    function InitialChild() {
      const anchor = useRef<HTMLButtonElement>(null);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <Overlay open anchorRef={anchor} onClose={vi.fn()}>
          <input autoFocus aria-label="Initial child field" />
        </Overlay>
        <button ref={anchor}>Late anchor</button>
      </Dialog>;
    }
    render(<InitialChild />);
    const owner = screen.getByRole('dialog', { name: 'Owner' });
    const input = screen.getByLabelText('Initial child field');
    expect(input.closest('.overlay')?.parentElement).toBe(owner);
    expect(input.closest('.overlay')?.parentElement?.closest('.overlay__content')).toBeNull();
    expect(input.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('keeps a menu successor in the surviving modal outlet and returns Tab to the modal controls', () => {
    const parentDefault = vi.fn();
    const childDefault = vi.fn();
    function Handoff() {
      const anchor = useRef<HTMLButtonElement>(null);
      const [menu, setMenu] = useState(false);
      const [picker, setPicker] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <button ref={anchor} onClick={() => setMenu(true)}>Open menu</button>
        <button onClick={parentDefault} data-overlay-default-action="">Parent action</button>
        <Overlay open={menu} anchorRef={anchor} onClose={() => setMenu(false)}>
          <Menu><button onClick={() => { setMenu(false); setPicker(true); }}>Open picker</button></Menu>
        </Overlay>
        <Overlay open={picker} anchorRef={anchor} onClose={() => setPicker(false)}>
          <input autoFocus aria-label="Picker field" />
          <button data-overlay-default-action="" onClick={childDefault}>Picker action</button>
        </Overlay>
      </Dialog>;
    }
    render(<Handoff />);
    const owner = screen.getByRole('dialog', { name: 'Owner' });
    const trigger = screen.getByText('Open menu');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(menu.closest('.overlay')?.parentElement).toBe(owner);
    fireEvent.keyDown(menu, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByText('Parent action'));
    fireEvent.click(trigger);
    const oldPortal = screen.getByRole('menu').closest('.overlay')!;
    fireEvent.click(screen.getByText('Open picker'));
    const input = screen.getByLabelText('Picker field');
    expect(oldPortal.isConnected).toBe(false);
    expect(input.closest('.overlay')?.parentElement).toBe(owner);
    expect(document.activeElement).toBe(input);
    expect(parentDefault).not.toHaveBeenCalled();
    expect(childDefault).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByLabelText('Picker field')).toBeNull();
    expect(owner.isConnected).toBe(true);
    owner.focus();
    fireEvent.keyDown(owner, { key: 'Enter' });
    expect(parentDefault).toHaveBeenCalledTimes(1);
    expect(childDefault).not.toHaveBeenCalled();
  });

  it('suspends a modal and its scoped transients behind an independent nested dialog, then restores them', () => {
    const parentKey = vi.fn();
    function Nested() {
      const anchor = useRef<HTMLButtonElement>(null);
      const [menu, setMenu] = useState(false);
      const [child, setChild] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <button ref={anchor} onClick={() => setMenu(true)}>Open menu</button>
        <Overlay open={menu} anchorRef={anchor} onClose={() => setMenu(false)}>
          <Menu>
            <button onKeyDown={parentKey} onClick={() => setChild(true)}>Open independent dialog</button>
          </Menu>
        </Overlay>
        <Dialog open={child} onClose={() => setChild(false)} aria-label="Independent">
          <input autoFocus aria-label="Independent field" />
        </Dialog>
      </Dialog>;
    }
    render(<Nested />);
    const owner = screen.getByRole('dialog', { name: 'Owner' });
    fireEvent.click(screen.getByText('Open menu'));
    const menu = screen.getByRole('menu');
    const trigger = screen.getByText('Open independent dialog');
    trigger.focus();
    fireEvent.click(trigger);
    const child = screen.getByRole('dialog', { name: 'Independent' });
    const input = screen.getByLabelText('Independent field');
    expect(child.closest('.overlay')?.parentElement).toBe(document.body);
    expect(owner.closest('.overlay')?.hasAttribute('inert')).toBe(true);
    expect(menu.closest('[inert]')).not.toBeNull();
    expect(input.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(fireEvent.keyDown(trigger, { key: 'x' })).toBe(false);
    expect(parentKey).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByLabelText('Independent field')).toBeNull();
    expect(owner.closest('.overlay')?.hasAttribute('inert')).toBe(false);
    expect(menu.closest('[inert]')).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(owner.isConnected).toBe(true);
  });

  it('does not use a modal outlet solely because an overlay is rendered by its React descendants', () => {
    function Independent() {
      const outside = useRef<HTMLButtonElement>(null);
      return <>
        <button ref={outside}>Outside geometry anchor</button>
        <Dialog open onClose={vi.fn()} aria-label="Owner">
          <Overlay open anchorRef={outside} onClose={vi.fn()}>
            <button>Independent anchored action</button>
          </Overlay>
        </Dialog>
      </>;
    }
    render(<Independent />);
    const action = screen.getByText('Independent anchored action');
    expect(action.closest('.overlay')?.parentElement).toBe(document.body);
  });

  it('retains an explicit anchored modal eligibility transition without remounting its contents', () => {
    function Dynamic() {
      const anchor = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      const [modal, setModal] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <button ref={anchor} onClick={() => setOpen(true)}>Anchor</button>
        <Overlay open={open} anchorRef={anchor} modal={modal} aria-label="Dynamic" onClose={vi.fn()}>
          <input aria-label="Retained field" defaultValue="initial" />
          <button onClick={() => setModal(value => !value)}>Change eligibility</button>
        </Overlay>
      </Dialog>;
    }
    render(<Dynamic />);
    const owner = screen.getByRole('dialog', { name: 'Owner' });
    fireEvent.click(screen.getByText('Anchor'));
    const field = screen.getByLabelText('Retained field') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'edited' } });
    expect(field.closest('.overlay')?.parentElement).toBe(document.body);
    field.focus();
    fireEvent.click(screen.getByText('Change eligibility'));
    expect(document.activeElement).toBe(field);
    expect(screen.getByLabelText('Retained field')).toBe(field);
    expect(field.value).toBe('edited');
    expect(owner.closest('.overlay')?.hasAttribute('inert')).toBe(true);
    expect(field.closest('[inert]')).toBeNull();
    fireEvent.click(screen.getByText('Change eligibility'));
    expect(screen.getByLabelText('Retained field')).toBe(field);
    expect(owner.closest('.overlay')?.hasAttribute('inert')).toBe(false);
  });


  it('initialises neutral focus when an existing menu becomes a modal picker', () => {
    function Swap() {
      const anchor = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      const [picker, setPicker] = useState(false);
      return <>
        <button ref={anchor} onClick={() => setOpen(true)}>Trigger</button>
        <Overlay open={open} onClose={() => setOpen(false)} anchorRef={anchor} modal={picker} aria-label="Picker">
          {picker ? <button>Pick</button> : <Menu><button onClick={() => setPicker(true)}>Open picker</button></Menu>}
        </Overlay>
      </>;
    }
    render(<Swap />);
    const trigger = screen.getByText('Trigger');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    menu.focus();
    const portal = menu.closest('.overlay');
    fireEvent.click(screen.getByText('Open picker'));
    const picker = screen.getByRole('dialog', { name: 'Picker' });
    expect(picker.closest('.overlay')).toBe(portal);
    expect(document.activeElement).toBe(picker);
    fireEvent.keyDown(picker, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('Pick'));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
  });

  it('uses the actual return target for a coordinate-only body anchor inside a modal', () => {
    function Coordinates() {
      const anchor = useRef<HTMLSpanElement>(null);
      const trigger = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <button ref={trigger} onClick={() => setOpen(true)}>Context trigger</button>
        {open && createPortal(<span ref={anchor} aria-hidden="true" data-testid="coordinate" />, document.body)}
        <Overlay open={open} anchorRef={anchor} returnFocusRef={trigger} onClose={() => setOpen(false)}>
          <Menu><button>Context action</button></Menu>
        </Overlay>
      </Dialog>;
    }
    render(<Coordinates />);
    const trigger = screen.getByText('Context trigger');
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(screen.getByTestId('coordinate').parentElement).toBe(document.body);
    expect(menu.closest('.overlay')?.parentElement).toBe(screen.getByRole('dialog', { name: 'Owner' }));
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('does not let a later registered scoped child outrank a newer body modal', () => {
    const lateClose = vi.fn();
    function Layers({ late }: { late: boolean }) {
      const anchor = useRef<HTMLButtonElement>(null);
      const [independent, setIndependent] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <button ref={anchor} onClick={() => setIndependent(true)}>Open independent</button>
        <Overlay open={late} anchorRef={anchor} onClose={lateClose}>
          <input autoFocus aria-label="Late child" />
        </Overlay>
        <Dialog open={independent} onClose={() => setIndependent(false)} aria-label="Independent">
          <input autoFocus aria-label="Active child" />
        </Dialog>
      </Dialog>;
    }
    const view = render(<Layers late={false} />);
    const owner = screen.getByRole('dialog', { name: 'Owner' });
    fireEvent.click(screen.getByText('Open independent'));
    const active = screen.getByLabelText('Active child');
    view.rerender(<Layers late />);
    const late = screen.getByLabelText('Late child');
    expect(late.closest('.overlay')?.parentElement).toBe(owner);
    expect(late.closest('[inert]')).not.toBeNull();
    expect(document.activeElement).toBe(active);
    expect(fireEvent.keyDown(late, { key: 'x' })).toBe(false);
    fireEvent.keyDown(active, { key: 'Escape' });
    expect(screen.queryByLabelText('Active child')).toBeNull();
    expect(lateClose).not.toHaveBeenCalled();
    expect(late.closest('[inert]')).toBeNull();
    late.focus();
    fireEvent.keyDown(late, { key: 'Escape' });
    expect(lateClose).toHaveBeenCalledTimes(1);
    view.rerender(<Layers late={false} />);
    expect(screen.queryByLabelText('Late child')).toBeNull();
  });

  it('keeps a scoped portal and its mounted field stable when the geometry anchor changes', () => {
    function Retarget() {
      const outside = useRef<HTMLButtonElement>(null);
      const inside = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      const [external, setExternal] = useState(false);
      return <>
        <button ref={outside}>Outside anchor</button>
        <Dialog open onClose={vi.fn()} aria-label="Owner">
          <button ref={inside} onClick={() => setOpen(true)}>Open scoped child</button>
          <Overlay open={open} anchorRef={external ? outside : inside} onClose={() => setOpen(false)}>
            <input aria-label="Scoped field" defaultValue="initial" />
            <button onClick={() => setExternal(true)}>Retarget geometry</button>
          </Overlay>
        </Dialog>
      </>;
    }
    render(<Retarget />);
    fireEvent.click(screen.getByText('Open scoped child'));
    const field = screen.getByLabelText('Scoped field') as HTMLInputElement;
    const portal = field.closest('.overlay')!;
    fireEvent.change(field, { target: { value: 'edited' } });
    fireEvent.click(screen.getByText('Retarget geometry'));
    expect(screen.getByLabelText('Scoped field')).toBe(field);
    expect(field.value).toBe('edited');
    expect(field.closest('.overlay')).toBe(portal);
    expect(portal.parentElement).toBe(screen.getByRole('dialog', { name: 'Owner' }));
  });

  it('isolates an active nested modal by suspending its sibling branches rather than its ancestor', () => {
    const parentKey = vi.fn();
    function DynamicScoped() {
      const anchor = useRef<HTMLButtonElement>(null);
      const [open, setOpen] = useState(false);
      const [modal, setModal] = useState(false);
      return <Dialog open onClose={vi.fn()} aria-label="Owner">
        <button ref={anchor} onKeyDown={parentKey} onClick={() => setOpen(true)}>Open scoped child</button>
        <Overlay open={open} anchorRef={anchor} {...(modal ? { modal: true } : {})}
          aria-label="Scoped dynamic" onClose={() => setOpen(false)}>
          <input aria-label="Scoped dynamic field" defaultValue="initial" />
          <button onClick={() => setModal(value => !value)}>Toggle scoped modality</button>
        </Overlay>
      </Dialog>;
    }
    render(<DynamicScoped />);
    const parent = screen.getByText('Open scoped child');
    fireEvent.click(parent);
    const field = screen.getByLabelText('Scoped dynamic field') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'edited' } });
    const portal = field.closest('.overlay')!;
    field.focus();
    fireEvent.click(screen.getByText('Toggle scoped modality'));
    expect(screen.getByLabelText('Scoped dynamic field')).toBe(field);
    expect(field.value).toBe('edited');
    expect(field.closest('.overlay')).toBe(portal);
    expect(parent.closest('[inert]')).not.toBeNull();
    expect(field.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(fireEvent.keyDown(parent, { key: 'x' })).toBe(false);
    expect(parentKey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Toggle scoped modality'));
    expect(parent.closest('[inert]')).toBeNull();
    expect(screen.getByLabelText('Scoped dynamic field')).toBe(field);
    expect(field.value).toBe('edited');
  });

  it('starts neutral on keyboard opening and respects a single composite entry in either direction', () => {
    fireEvent.keyDown(document, { key: 'Enter' });
    render(<Dialog open onClose={vi.fn()}>
      <div>
        <button tabIndex={-1}>First</button>
        <button>Current</button>
        <button tabIndex={-1}>Next</button>
      </div>
      <button>Content</button>
    </Dialog>);
    const surface = screen.getByRole('dialog');
    const current = screen.getByText('Current');
    const content = screen.getByText('Content');
    expect(document.activeElement).toBe(surface);
    fireEvent.keyDown(surface, { key: 'Tab' });
    expect(document.activeElement).toBe(current);
    fireEvent.keyDown(current, { key: 'Tab' });
    expect(document.activeElement).toBe(content);
    fireEvent.keyDown(content, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(current);
    surface.focus();
    fireEvent.keyDown(surface, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(content);
  });
});
