import { describe, expect, it } from 'vitest';
import { SNAPSHOT_GEOMETRY, snapshotCaptureHeight } from './snapshotGeometry';

describe('shared snapshot geometry', () => {
  it('uses 420 CSS px layout at fixed 720px output without changing the portrait cap', () => {
    expect(SNAPSHOT_GEOMETRY).toEqual({ layoutWidth: 420, rasterWidth: 720, rasterMaxHeight: 900 });
    expect(snapshotCaptureHeight(420, 48.2)).toBe(49);
    expect(snapshotCaptureHeight(420, 525)).toBe(525);
    expect(snapshotCaptureHeight(420, 1800)).toBe(525);
  });

  it('rejects nonmatching or invalid measurements and caps fractional widths safely', () => {
    expect(snapshotCaptureHeight(720, 90)).toBeNull();
    expect(snapshotCaptureHeight(320, 90)).toBeNull();
    expect(snapshotCaptureHeight(360, 90)).toBeNull();
    expect(snapshotCaptureHeight(420, 0)).toBeNull();
    expect(snapshotCaptureHeight(420, Infinity)).toBeNull();
    expect(snapshotCaptureHeight(NaN, 90)).toBeNull();
    expect(snapshotCaptureHeight(419.75, 800)).toBe(524);
    expect(snapshotCaptureHeight(420.25, 800)).toBe(525);
  });
});
