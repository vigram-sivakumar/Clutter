import { describe, expect, it } from 'vitest';
import { toEditorReveal } from './PendingEditorReveal';

describe('application positional reveal boundary', () => {
  const markdown = 'first\r\nsecond\rthird\nneedle';
  const snapshot = { pageId: 'p', markdown, source: { markdown } };
  const normalized = 'first\nsecond\nthird\nneedle';
  const current = { isBodySnapshotCurrent: () => true };

  it('converts raw task, tag, reference and heading offsets to normalized editor positions', () => {
    const from = markdown.indexOf('needle');
    const reveal = toEditorReveal({ pageId: 'p', snapshot, ranges: [{ from, to: from + 6 }] }, current);
    expect(reveal.ranges).toEqual([{ from: normalized.indexOf('needle'), to: normalized.length }]);
    expect(reveal.validate(normalized)).toBe(true);
    expect(reveal.validate(markdown)).toBe(false);
  });

  it('does not convert search offsets twice', () => {
    const ranges = [{ from: normalized.indexOf('needle'), to: normalized.length }];
    const reveal = toEditorReveal({ pageId: 'p', snapshot, ranges, rangeSpace: 'editor' }, current);
    expect(reveal.ranges).toBe(ranges);
    expect(reveal.validate(normalized)).toBe(true);
  });

  it('refuses the same text when the originating source is no longer current', () => {
    const reveal = toEditorReveal({ pageId: 'p', snapshot, ranges: [{ from: 0, to: 5 }] }, { isBodySnapshotCurrent: () => false });
    expect(reveal.validate(normalized)).toBe(false);
  });

  it('refuses mismatched source-page identity and malformed positions', () => {
    expect(toEditorReveal({ pageId: 'other', snapshot, ranges: [{ from: 0, to: 5 }] }, current).validate(normalized)).toBe(false);
    expect(toEditorReveal({ pageId: 'p', snapshot, ranges: [{ from: 0, to: 999 }] }, current).validate(normalized)).toBe(false);
  });
});
