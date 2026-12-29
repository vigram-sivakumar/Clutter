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
  parameters: { docs: { description: { component: 'Reusable scheduling draft. Calendar stays visible while editing time; Repeat opens a replacement view. Only Done applies the draft. Preview state only — no task or Core writes.' } } },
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
    expect(canvas.getByRole('textbox', { name: 'Time' })).toBeDisabled();
    expect(canvas.getByRole('button', { name: 'Repeat never' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No date');
  },
};

// Contracts authored for the existing catalogue runner; not executed in this task.
export const DraftAppliesTogether = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /December 30, 2026/ }));
    const time = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.type(time, '09:10');
    expect(canvas.getByRole('grid')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Repeat never' }));
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Every month on the 30th' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No schedule applied yet.');
    expect(canvas.getByRole('textbox', { name: 'Time' })).toHaveValue('09:10');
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
    const time = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.type(time, '25:70');
    expect(time).toHaveAttribute('aria-invalid', 'true');
    expect(canvas.getByRole('button', { name: 'Done' })).toBeDisabled();
    await userEvent.clear(time);
    await userEvent.type(time, '09:10');
    expect(canvas.getByRole('button', { name: 'Done' })).toBeEnabled();
    await userEvent.click(canvas.getByRole('menuitem', { name: '09:15' }));
    expect(time).toHaveValue('09:15');
    expect(canvas.queryByRole('menu', { name: '15-minute suggestions' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear time' }));
    expect(time).toHaveValue('');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(canvas.getByTestId('applied-schedule')).toHaveAttribute('data-time', '');
  },
};

export const TimeKeyboard = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const time = canvas.getByRole('textbox', { name: 'Time' });
    await userEvent.click(time);
    await userEvent.keyboard('{ArrowDown}');
    expect(time.getAttribute('aria-activedescendant')).toBeTruthy();
    await userEvent.keyboard('{Enter}');
    expect(time).toHaveValue('00:00');
    expect(time).toHaveFocus();
    expect(canvas.getByRole('button', { name: 'Time suggestions' })).toHaveAttribute('aria-expanded', 'false');
  },
};

export const CustomRepeat = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Repeat never' }));
    await userEvent.click(canvas.getByRole('menuitem', { name: 'Custom' }));
    await userEvent.clear(canvas.getByRole('spinbutton', { name: 'Repeat interval' }));
    expect(canvas.getByRole('button', { name: 'Use repeat' })).toBeDisabled();
    await userEvent.type(canvas.getByRole('spinbutton', { name: 'Repeat interval' }), '2');
    await userEvent.click(canvas.getByRole('button', { name: 'Monday' }));
    await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Ends' }), 'count');
    await userEvent.clear(canvas.getByRole('spinbutton', { name: 'Number of occurrences' }));
    await userEvent.type(canvas.getByRole('spinbutton', { name: 'Number of occurrences' }), '3');
    await userEvent.click(canvas.getByRole('button', { name: 'Use repeat' }));
    expect(canvas.getByRole('grid')).toBeVisible();
    expect(canvas.getByTestId('applied-schedule')).toHaveTextContent('No schedule applied yet.');
    await userEvent.click(canvas.getByRole('button', { name: 'Done' }));
    expect(JSON.parse(canvas.getByTestId('applied-schedule').dataset.repeat)).toEqual({
      frequency: 'weekly', interval: 2, weekdays: ['TU', 'MO'], end: { type: 'count', count: 3 },
    });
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
    const time = within(dialog).getByRole('textbox', { name: 'Time' });
    await userEvent.type(time, '10:10');
    await userEvent.keyboard('{Escape}');
    expect(within(dialog).queryByRole('menu', { name: '15-minute suggestions' })).toBeNull();
    expect(dialog).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule' })).toBeNull());
    expect(trigger).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const reopened = await screen.findByRole('dialog', { name: 'Schedule' });
    expect(within(reopened).getByRole('textbox', { name: 'Time' })).toHaveValue('');
    await userEvent.keyboard('{Escape}');
  },
};

export const OutsideClickDiscards = {
  render: () => <Example inPopover />,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button', { name: 'Schedule' });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Schedule' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Time' }), '10:10');
    await userEvent.click(document.elementFromPoint(4, 4));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule' })).toBeNull());
    await userEvent.click(trigger);
    const reopened = await screen.findByRole('dialog', { name: 'Schedule' });
    expect(within(reopened).getByRole('textbox', { name: 'Time' })).toHaveValue('');
    await userEvent.keyboard('{Escape}');
  },
};
