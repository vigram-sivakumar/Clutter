import { describe, expect, it } from 'vitest';
import { formatReferenceLabel, formatReferenceTarget } from './referenceLabels';

describe('reference display labels', () => {
  it('joins the resolved title and literal heading without interpreting their content', () => {
    expect(formatReferenceLabel(['Note', 'One/Two'])).toBe('Note › One/Two');
    expect(formatReferenceLabel(['Daily note'])).toBe('Daily note');
  });

  it.each([
    ['note', 'Projects/Weekly/Plan', 'Projects › Weekly › Plan'],
    ['note', 'Projects/Plan#One/Two', 'Projects › Plan › One/Two'],
    ['note', 'Plan#^block-id', 'Plan › ^block-id'],
    ['note', 'Plan', 'Plan'],
    ['note', 'A//B#Heading/Part', 'A ›  › B › Heading/Part'],
    ['file', 'Attachments/Pasted image 21.png', 'Attachments › Pasted image 21.png'],
    ['file', 'Assets/A#B.pdf', 'Assets › A#B.pdf'],
    ['file', 'https://example.com/a/b.png?x=1#frag', 'https://example.com/a/b.png?x=1#frag'],
    ['file', '//example.com/a/b.png', '//example.com/a/b.png'],
    ['file', 'data:image/png;base64,AB/CD', 'data:image/png;base64,AB/CD'],
    ['file', 'app://vault/a/b.png', 'app://vault/a/b.png'],
    ['file', '/absolute/a/b.png', '/absolute/a/b.png'],
    ['file', 'C:/Pictures/a.png', 'C:/Pictures/a.png'],
  ] as const)('formats %s target %s for display only', (kind, target, expected) => {
    expect(formatReferenceTarget(target, kind)).toBe(expected);
  });
});
