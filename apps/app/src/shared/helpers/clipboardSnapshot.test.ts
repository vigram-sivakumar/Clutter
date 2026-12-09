// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { captureClipboard, CLUTTER_TABLE_MIME } from './clipboardSnapshot';

describe('shared clipboard capture boundary', () => {
  it('reads each supported representation once and exposes stable values', () => {
    const getData = vi.fn((type: string): string => type === 'text/plain' ? 'A\tB' : type === CLUTTER_TABLE_MIME ? '{}' : '');
    const snapshot = captureClipboard({ getData });
    expect(getData).toHaveBeenCalledTimes(4);
    expect(snapshot.text).toBe('A\tB');
    expect(snapshot.internalTable).toBe('{}');
    getData.mockReturnValue('changed');
    expect(snapshot.getData('text/plain')).toBe('A\tB');
    expect(snapshot.getData('text/html')).toBe('');
    expect(snapshot.getData('unknown')).toBe('');
    expect(getData).toHaveBeenCalledTimes(4);
    expect(Object.isFrozen(snapshot)).toBe(true);
  });
  it('keeps file references without reading bytes during capture', () => {
    const file = new File(['x'], 'x.pdf', { type: 'application/pdf' });
    const snapshot = captureClipboard({ getData: () => '', files: [file] as unknown as FileList });
    expect(snapshot.files[0]).toBe(file);
    expect(Object.isFrozen(snapshot.files)).toBe(true);
  });
});
