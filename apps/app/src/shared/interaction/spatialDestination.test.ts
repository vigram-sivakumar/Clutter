import { describe, expect, it } from 'vitest';
import { spatialDestination } from './focusNavigation';

describe('responsive spatial navigation', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'list'];
  const rect = (top: number, left: number, width = 100, height = 100) => ({ top, left, width, height });
  it('uses live rows, nearest centre, bounded edges and full-width section transitions', () => {
    const boxes = new Map([
      ['a', rect(0, 0)], ['b', rect(0, 110, 100, 80)], ['c', rect(0, 220)],
      ['d', rect(110, 0)], ['e', rect(110, 110)], ['list', rect(220, 0, 320, 40)],
    ]);
    const bounds = (id: string) => boxes.get(id)!;
    expect(spatialDestination(ids, 'b', 'ArrowRight', bounds)).toBe('c');
    expect(spatialDestination(ids, 'c', 'ArrowRight', bounds)).toBe('c');
    expect(spatialDestination(ids, 'c', 'ArrowDown', bounds)).toBe('e');
    expect(spatialDestination(ids, 'e', 'ArrowDown', bounds)).toBe('list');
    expect(spatialDestination(ids, 'list', 'ArrowUp', bounds)).toBe('e');
    expect(spatialDestination(ids, 'list', 'Home', bounds)).toBe('a');
    expect(spatialDestination(ids, 'a', 'End', bounds)).toBe('list');
    boxes.set('c', rect(110, 0)); boxes.set('d', rect(110, 110));
    boxes.set('e', rect(220, 0)); boxes.set('list', rect(330, 0, 210, 40));
    expect(spatialDestination(ids, 'b', 'ArrowDown', bounds)).toBe('d');
  });
  it('uses bounded DOM vertical order in the absence of layout', () => {
    const zero = () => rect(0, 0, 0, 0);
    expect(spatialDestination(ids, 'b', 'ArrowDown', zero)).toBe('c');
    expect(spatialDestination(ids, 'b', 'ArrowLeft', zero)).toBe('b');
    expect(spatialDestination(ids, 'missing', 'ArrowUp', zero)).toBeUndefined();
  });
});
