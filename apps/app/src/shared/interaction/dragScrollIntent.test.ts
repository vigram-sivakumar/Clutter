import { describe, expect, it } from 'vitest';
import { createDragScrollIntent } from './dragScrollIntent';
describe('directional drag scroll admission', () => {
  it('does not arm on press or sideways movement', () => {
    const intent = createDragScrollIntent({x:100,y:20});
    expect(intent.allows('y',-480)).toBe(false);
    intent.move({x:150,y:20});
    expect(intent.allows('y',-480)).toBe(false);
    expect(intent.allows('x',480)).toBe(true);
  });
  it('arms towards either edge only after directional travel, holds on rest, and disarms on reversal', () => {
    const intent = createDragScrollIntent({x:100,y:20});
    intent.move({x:100,y:18});
    expect(intent.allows('y',-480)).toBe(false);
    intent.move({x:100,y:15});
    expect(intent.allows('y',-480)).toBe(true);
    expect(intent.allows('y',480)).toBe(false);
    intent.move({x:140,y:15});
    expect(intent.allows('y',-480)).toBe(true);
    intent.move({x:140,y:16});
    expect(intent.allows('y',-480)).toBe(false);
    intent.move({x:140,y:20});
    expect(intent.allows('y',480)).toBe(true);
    expect(intent.allows('y',0)).toBe(false);
  });
});
