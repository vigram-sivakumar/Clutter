import { describe, expect, it } from 'vitest';
import { planSeparatedBlockInsertion } from './blockInsertionBoundaries';

describe('separated block source insertion', () => {
  it.each([
    ['Before\n|-|\nAfter', 'Before\n\nTABLE\n\nAfter'],
    ['Before\n\n|-|\n\nAfter', 'Before\n\nTABLE\n\nAfter'],
    ['|-|', 'TABLE'],
    ['\n|-|\n', '\nTABLE\n'],
    ['Before\n \t\n|-|\n \t\nAfter', 'Before\n \t\nTABLE\n \t\nAfter'],
    ['Before\n\n\n|-|\n\n\nAfter', 'Before\n\n\nTABLE\n\n\nAfter'],
  ])('preserves edge and additional whitespace for %j', (source, expected) => {
    const at = source.indexOf('|-|');
    const plan = planSeparatedBlockInsertion(source, at, at + 3, 'TABLE');
    expect(plan.expected).toBe(expected);
    expect(expected.slice(plan.at, plan.at + 5)).toBe('TABLE');
  });
});
