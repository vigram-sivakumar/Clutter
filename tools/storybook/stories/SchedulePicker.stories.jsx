import React, { useRef, useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { SchedulePicker } from '../../../packages/ui/src/components/schedule-picker/SchedulePicker.jsx';
import { repeatLabel } from '../../../packages/ui/src/components/schedule-picker/schedulePresets.mjs';
import { formatDateDisplay } from '../../../packages/ui/src/components/calendar/dates/dateDisplay.mjs';
import { Overlay } from '../../../packages/ui/src/components/overlay/Overlay';
import { Button } from '../../../packages/ui/src/components/button/Button.jsx';
import { Case } from '../storyHelpers.jsx';

export default {
  title: 'Components/Schedule picker', component: SchedulePicker,
  parameters: { docs: { description: { component: 'Reusable scheduling draft. Time and Repeat open replacement menus; Custom repeat expands inline. Only Done applies the draft. Preview state only — no task or Core writes.' } } },
};

const dateOnly = { date: '2026-12-29' };
const scheduled = { ...dateOnly, time: '09:00', repeat: { frequency: 'weekly', interval: 1, weekdays: ['TU'] } };

function Example({ initialValue = dateOnly, inPopover = false, weekStart }) {
  const [value, setValue] = useState(initialValue);
  const [applied, setApplied] = useState(false);
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  function apply(next) {
    setValue(next);
    setApplied(true);
    setOpen(false);
  }
  const picker = <SchedulePicker initialValue={value} onApply={apply} weekStart={weekStart} />;
  return <Case name="Local preview — changes apply with Done">
    <div style={{ display: 'grid', gap: 'var(--space-16)', alignContent: 'start', minHeight: inPopover ? 600 : undefined }}>
      {inPopover ? <>
        <Button ref={anchor} variant="filled" size="large" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen(true)}>Schedule</Button>
        <Overlay modal open={open} onClose={() => setOpen(false)} anchorRef={anchor} returnFocusRef={anchor}
          aria-label="Schedule" side="bottom" alignment="start">{picker}</Overlay>
      </> : picker}
      <output aria-live="polite" data-testid="applied-schedule"
        data-date={applied ? value.date ?? '' : ''} data-time={applied ? value.time ?? '' : ''}
        data-repeat={applied ? JSON.stringify(value.repeat ?? null) : ''}>
        {!applied ? 'No schedule applied yet.' : !value.date ? 'No date' :
          `Applied: ${formatDateDisplay(value.date)} · ${value.time || 'Date only'} · ${repeatLabel(value.date, value.repeat)}`}
      </output>
    </div>
  </Case>;
}

export const Playground = { render: () => <Example /> };
export const WithTimeAndRepeat = { render: () => <Example initialValue={scheduled} /> };
export const InPopover = { render: () => <Example inPopover initialValue={scheduled} /> };
export const NoDate = {
  render: () => <Example initialValue={{}} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole('button', { name: 'Time' })).toHaveAttribute('aria-disabled', 'true');
    expect(canvas.getByRole('button', { name: 'Repeat never' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No date');
  },
};

// Contracts follow the final menu composition. They remain UNRUN in this task.
export const DraftAppliesTogether = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /December 30, 2026/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Time' }));
    const time = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.clear(time);
    await userEvent.type(time, '09:10{Enter}');
    expect(canvas.getByRole('grid')).toBeVisible();
    expect(canvas.getByRole('button', { name: /^Time 09:10/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Repeat never' }));
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Every month on the 30th' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No schedule applied yet.');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-date', '2026-12-30');
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-time', '09:10');
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-repeat', JSON.stringify({ frequency: 'monthly', interval: 1, invalidDate: 'previous' }));
  },
};

export const TimeSuggestionsAndValidation = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Time' }));
    const time = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.clear(time);
    await userEvent.type(time, '25:70{Enter}');
    expect(time).toHaveAttribute('aria-invalid', 'true');
    expect(canvas.getByRole('alert')).toHaveTextContent('Use a time such as 09:10.');
    expect(canvas.getByRole('menu', { name: 'Time options' })).toBeVisible();
    await userEvent.clear(time);
    await userEvent.type(time, '09:10{Enter}');
    await userEvent.click(canvas.getByRole('button', { name: /^Time 09:10/ }));
    expect(canvas.getByRole('textbox', { name: 'Time' })).toHaveValue('09:10');
    expect(canvas.getByRole('menuitem', { name: '09:10' })).toBeVisible();
    await userEvent.click(canvas.getByRole('menuitem', { name: '09:15' }));
    expect(canvas.getByRole('button', { name: /^Time 09:15/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear time' }));
    expect(canvas.getByRole('button', { name: 'Time' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-time', '');
  },
};

export const TimeKeyboard = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'Time' }).focus();
    await userEvent.keyboard('{Enter}');
    // The input owns focus so typing extends the prefilled 09:00; arrows move the menu's highlight.
    expect(canvas.getByRole('textbox', { name: 'Time' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(canvas.getByRole('button', { name: /^Time 00:00/ })).toHaveFocus();
    expect(canvas.getByRole('grid')).toBeVisible();
  },
};

export const LivePresetMatching = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Time' }));
    const input = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.clear(input);
    await userEvent.type(input, '09');
    expect(input).toHaveValue('09');
    expect(canvas.getByRole('menuitem', { name: '09:00' })).toHaveClass('entry-selected');
    await userEvent.type(input, ':1');
    expect(input).toHaveValue('09:1');
    const selected = canvas.getByRole('menuitem', { name: '09:15' });
    expect(selected).toHaveClass('entry-selected');
    expect(input).toHaveAttribute('aria-activedescendant', selected.id);
    await waitFor(() => {
      const list = selected.parentElement.getBoundingClientRect();
      const row = selected.getBoundingClientRect();
      expect(row.top).toBeGreaterThanOrEqual(list.top);
      expect(row.bottom).toBeLessThanOrEqual(list.bottom);
    });
    await userEvent.keyboard('{Backspace}3');
    expect(input).toHaveValue('09:3');
    expect(canvas.getByRole('menuitem', { name: '09:30' })).toHaveClass('entry-selected');
    await userEvent.keyboard('{Backspace}4');
    expect(input).toHaveValue('09:4');
    expect(canvas.getByRole('menuitem', { name: '09:45' })).toHaveClass('entry-selected');
    expect(input).toHaveFocus();
    expect(canvas.getByRole('menu', { name: 'Time options' })).toBeVisible();
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No schedule applied yet.');
    await userEvent.click(canvas.getByRole('button', { name: 'Back to calendar' }));
    expect(canvas.getByRole('button', { name: /^Time 09:45/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-time', '09:45');
  },
};

export const LiveShorthandAndClear = {
  render: () => <Example initialValue={scheduled} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Time 09:00/ }));
    const input = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.clear(input);
    expect(canvas.getByRole('menuitem', { name: 'No time' })).toHaveClass('entry-selected');
    await userEvent.type(input, '9');
    expect(input).toHaveValue('9');
    expect(canvas.getByRole('menuitem', { name: '09:00' })).toHaveClass('entry-selected');
    await userEvent.type(input, ':1');
    await userEvent.keyboard('{Backspace}2');
    expect(input).toHaveValue('9:2');
    expect(canvas.getByRole('menuitem', { name: '09:15' })).toHaveClass('entry-selected');
    await userEvent.type(input, '0');
    expect(input).toHaveValue('9:20');
    expect(canvas.getByRole('menuitem', { name: '09:20' })).toHaveClass('entry-selected');
    await userEvent.clear(input);
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(canvas.getByRole('menuitem', { name: 'No time' })).toHaveClass('entry-selected');
    expect(canvas.getByRole('menu', { name: 'Time options' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Back to calendar' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-time', '');
    expect(JSON.parse(canvas.getByTestId('applied-schedule').dataset.repeat)).toEqual(scheduled.repeat);
  },
};

export const CustomRepeat = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Repeat never' }));
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Custom' }));
    await userEvent.clear(canvas.getByRole('spinbutton', { name: 'Repeat interval' }));
    expect(canvas.getByRole('button', { name: 'Done' })).toBeDisabled();
    await userEvent.type(canvas.getByRole('spinbutton', { name: 'Repeat interval' }), '2');
    await userEvent.click(canvas.getByRole('button', { name: 'Monday' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByRole('grid')).toBeVisible();
    expect(canvas.getByRole('button', { name: /^Repeat every 2 weeks on Mon, Tue/ })).toBeVisible();
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No schedule applied yet.');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(JSON.parse(canvas.getByTestId('applied-schedule').dataset.repeat)).toEqual({
      frequency: 'weekly', interval: 2, weekdays: ['TU', 'MO'],
    });
  },
};

export const ClearResetsDraft = {
  render: () => <Example initialValue={scheduled} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear repeat' }));
    expect(canvas.getByRole('button', { name: 'Repeat never' })).toBeVisible();
    expect(canvas.getByRole('button', { name: /^Time 09:00/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    expect(canvas.getByRole('button', { name: 'Time' })).toHaveAttribute('aria-disabled', 'true');
    expect(canvas.getByRole('button', { name: 'Repeat never' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No date');
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-repeat', 'null');
  },
};

export const UnitMenuReturnsToCustom = {
  render: () => <Example inPopover />,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'Schedule' });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Schedule' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Repeat never' }));
    await userEvent.click(within(dialog).getByRole('menuitem', { name: 'Custom' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Repeat unit: Week' }));
    const units = await screen.findByRole('menu', { name: 'Repeat unit' });
    await userEvent.click(within(units).getByRole('menuitem', { name: 'Day' }));
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Repeat unit' })).toBeNull());
    expect(within(dialog).getByRole('button', { name: 'Repeat unit: Day' })).toBeVisible();
    expect(within(dialog).queryByRole('group', { name: 'Repeat on days' })).toBeNull();
    within(dialog).getByRole('button', { name: 'Repeat unit: Day' }).focus();
    await userEvent.keyboard('{Enter}{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Repeat unit' })).toBeNull());
    expect(within(dialog).getByRole('spinbutton', { name: 'Repeat interval' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(within(dialog).getByRole('grid')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule' })).toBeNull());
  },
};

export const EscapeAndDiscard = {
  render: () => <Example inPopover />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Schedule' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Schedule' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Repeat never' }));
    await userEvent.keyboard('{Escape}');
    expect(within(dialog).getByRole('grid')).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Time' }));
    await userEvent.clear(within(dialog).getByRole('textbox', { name: 'Time' }));
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Time' }), '10:10');
    await userEvent.keyboard('{Escape}');
    expect(within(dialog).getByRole('grid')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: /^Time 10:10/ })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule' })).toBeNull());
    expect(trigger).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const reopened = await screen.findByRole('dialog', { name: 'Schedule' });
    await userEvent.click(within(reopened).getByRole('button', { name: 'Time' }));
    // Opening Time on a timeless draft prefills 09:00; the discarded draft never kept a time.
    expect(within(reopened).getByRole('textbox', { name: 'Time' })).toHaveValue('09:00');
    await userEvent.keyboard('{Escape}{Escape}');
  },
};

export const OutsideClickDiscards = {
  render: () => <Example inPopover />,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'Schedule' });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Schedule' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Time' }));
    await userEvent.clear(within(dialog).getByRole('textbox', { name: 'Time' }));
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Time' }), '10:10{Enter}');
    await userEvent.click(document.elementFromPoint(4, 4));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule' })).toBeNull());
    await userEvent.click(trigger);
    const reopened = await screen.findByRole('dialog', { name: 'Schedule' });
    expect(within(reopened).getByRole('button', { name: 'Time' })).toBeVisible();
    expect(within(reopened).queryByRole('button', { name: /^Time 10:10/ })).toBeNull();
    await userEvent.keyboard('{Escape}');
  },
};
