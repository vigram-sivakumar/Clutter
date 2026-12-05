import { describe, expect, it } from 'vitest';
import { decodeSnapshotPng } from './nativeSnapshotCapture';

function png(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  bytes.set([73, 72, 68, 82], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe('native snapshot transport header', () => {
  it('retains actual natural height instead of expanding a short note', () => {
    const bytes = png(720, 48);
    expect(decodeSnapshotPng(bytes)).toEqual({ png: bytes, width: 720, height: 48 });
  });
  it('rejects invalid signatures and unbounded geometry', () => {
    expect(() => decodeSnapshotPng(new Uint8Array(33))).toThrow('Invalid');
    expect(() => decodeSnapshotPng(png(1440, 48))).toThrow('dimensions');
    expect(() => decodeSnapshotPng(png(720, 902))).toThrow('dimensions');
    expect(() => decodeSnapshotPng(png(720, 0))).toThrow('dimensions');
  });
});
