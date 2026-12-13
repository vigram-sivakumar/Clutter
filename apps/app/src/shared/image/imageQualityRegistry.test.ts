import { describe, expect, it } from 'vitest';
import { createImageQualityRegistry } from './imageQualityRegistry';

describe('session image quality evidence', () => {
  it('retains highest successful actual width, not the last request', () => {
    const registry = createImageQualityRegistry();
    registry.remember('canonical', 'regular', 1080);
    registry.remember('canonical', 'sharp', 2400);
    registry.remember('canonical', 'regular', 1080);
    registry.remember('canonical', 'zero', 0);
    expect(registry.preferred('canonical', 'regular')).toBe('sharp');
    expect(registry.preferred('canonical', 'intermediate', 1600)).toBe('sharp');
    expect(registry.preferred('canonical', 'larger', 3200)).toBe('larger');
    expect(registry.preferred('other canonical', 'regular')).toBe('regular');
    registry.forget('canonical', 'regular');
    expect(registry.preferred('canonical', 'regular')).toBe('sharp');
    registry.forget('canonical', 'sharp');
    expect(registry.preferred('canonical', 'regular')).toBe('regular');
  });

  it('bounds the number of remembered identities', () => {
    const registry = createImageQualityRegistry(2);
    registry.remember('a', 'a-large', 2400);
    registry.remember('b', 'b-large', 2400);
    registry.remember('c', 'c-large', 2400);
    expect(registry.preferred('a', 'a-small')).toBe('a-small');
    expect(registry.preferred('b', 'b-small')).toBe('b-large');
    expect(registry.preferred('c', 'c-small')).toBe('c-large');
  });
});
