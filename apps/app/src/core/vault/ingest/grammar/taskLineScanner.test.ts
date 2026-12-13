import { describe, expect, it } from 'vitest';
import { scanTaskLine, scanTaskLineWithDueDateRange } from './taskLineScanner';

describe('shared physical task-line grammar', () => {
  it.each([
    ['- [ ] Review @2026-12-05T14:30', { text: 'Review @2026-12-05T14:30', completed: false, dueDate: '2026-12-05', dueTime: '14:30' }],
    ['  - [X] Review @2026-12-05 @due:2026-12-06T15:30 @completed:2026-12-02', { text: 'Review @2026-12-05', completed: true, dueDate: '2026-12-06', dueTime: '15:30', completedAt: '2026-12-02' }],
    ['- [ ] Review @due:invalid @priority:high', { text: 'Review @priority:high', completed: false, dueDate: 'invalid' }],
    ['- [ ] Review @2026-12-05 @2026-12-06', { text: 'Review @2026-12-05 @2026-12-06', completed: false, dueDate: '2026-12-05' }],
    ['- [ ] Review @completed:old @completed:new', { text: 'Review', completed: false, completedAt: 'new' }],
    ['- [ ] Review foo@2026-12-05 @due:', { text: 'Review foo@2026-12-05 @due:', completed: false }],
  ] as const)('retains existing extraction semantics for %s', (source, expected) => {
    expect(scanTaskLine(source)).toEqual({
      dueDate: undefined, dueTime: undefined, completedAt: undefined, ...expected,
    });
  });

  it.each(['- [ ]', '- [ ] ', '> - [ ] Review', '1. [ ] Review', 'Review'])(
    'does not recognise unsupported/empty task line %s', source => {
      expect(scanTaskLine(source)).toBeNull();
    },
  );

  it('keeps the existing legacy capture behaviour for metadata inside a reference', () => {
    expect(scanTaskLine('- [ ] Review ![[Meeting @2026-12-05]]')?.dueDate).toBe('2026-12-05');
  });
});

describe('the due-date occurrence in the original source line', () => {
  it.each(['- [ ] @2026-12-05', '- [ ] Review @2026-12-05'])(
    'maps the exact date range with an empty or whitespace boundary: %s', source => {
      const token = '@2026-12-05';
      const from = source.indexOf(token);
      const result = scanTaskLineWithDueDateRange(source);
      expect(result?.task.dueDate).toBe('2026-12-05');
      expect(result?.dueDateRange).toEqual({ from, to: from + token.length });
    },
  );

  it('maps past stripped metadata and whitespace to the first exact date, including its time', () => {
    const token = '@2026-12-05T14:30';
    const source = `  - [ ] Review @completed:old  @completed:new   ${token} then ${token}`;
    const result = scanTaskLineWithDueDateRange(source);
    const from = source.indexOf(token);
    expect(result?.dueDateRange).toEqual({ from, to: from + token.length });
    expect(result?.task).toEqual(scanTaskLine(source));
  });

  it('does not nominate an ordinary date when legacy due metadata wins, even at the same value', () => {
    const source = '- [ ] Review @2026-12-05 @due:2026-12-05';
    expect(scanTaskLineWithDueDateRange(source)).toEqual({
      task: scanTaskLine(source), dueDateRange: undefined,
    });
    expect(scanTaskLine(source)?.dueDate).toBe('2026-12-05');
  });

  it('does not assign a range to an undated task or recognise an ordered checkbox as a task', () => {
    expect(scanTaskLineWithDueDateRange('- [ ] Review')?.dueDateRange).toBeUndefined();
    expect(scanTaskLineWithDueDateRange('1. [ ] Review @2026-12-05')).toBeNull();
  });
});
