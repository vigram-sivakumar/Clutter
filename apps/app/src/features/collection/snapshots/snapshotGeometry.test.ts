import { describe, expect, it } from 'vitest';
import { SNAPSHOT_GEOMETRY, snapshotCaptureHeight } from './snapshotGeometry';

describe('shared snapshot geometry', () => {
  it('uses 360 CSS px layout at 2x output without changing the portrait cap', () => {
    expect(SNAPSHOT_GEOMETRY).toEqual({ layoutWidth: 360, rasterWidth: 720, rasterMaxHeight: 900 });
    expect(snapshotCaptureHeight(360, 48.2)).toBe(49);
    expect(snapshotCaptureHeight(360, 450)).toBe(450);
    expect(snapshotCaptureHeight(360, 1800)).toBe(450);
  });

  it('rejects nonmatching or invalid measurements and caps fractional widths safely', () => {
    expect(snapshotCaptureHeight(720, 90)).toBeNull();
    expect(snapshotCaptureHeight(320, 90)).toBeNull();
    expect(snapshotCaptureHeight(360, 0)).toBeNull();
    expect(snapshotCaptureHeight(360, Infinity)).toBeNull();
    expect(snapshotCaptureHeight(NaN, 90)).toBeNull();
    expect(snapshotCaptureHeight(359.75, 800)).toBe(449);
    expect(snapshotCaptureHeight(360.25, 800)).toBe(450);
  });
});
