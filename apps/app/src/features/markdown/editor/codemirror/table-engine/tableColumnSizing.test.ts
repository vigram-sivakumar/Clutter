// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allocateTableColumnWidths, attachTableColumnSizing } from './tableColumnSizing';

const allocate = (preferred: number[], available: number) =>
  allocateTableColumnWidths(preferred, available, 110, 420);

describe('bounded intrinsic column allocation', () => {
  it('fills small empty tables equally', () => {
    expect(allocate([0, 0], 720)).toEqual([360, 360]);
    expect(allocate([0, 0, 0], 720)).toEqual([240, 240, 240]);
  });
  it('redistributes spare width without exceeding the content-heavy column cap', () => {
    expect(allocate([800, 0], 720)).toEqual([420, 300]);
    expect(allocate([800, 0, 0], 720)).toEqual([420, 150, 150]);
    expect(allocate([400, 300, 110], 1200)).toEqual([420, 420, 360]);
  });
  it('never shrinks a preferred column to make more columns fit', () => {
    expect(allocate([800, 0, 0, 0, 0, 0], 720)).toEqual([420, 110, 110, 110, 110, 110]);
    expect(allocate([800, 200, 0], 300)).toEqual([420, 200, 110]);
    expect(allocate([800], 720)).toEqual([420]);
    expect(allocate([0, 0, 0], 100)).toEqual([110, 110, 110]);
  });
  it('preserves every bound and fills exactly when there is capacity', () => {
    for (let count = 1; count <= 12; count++) {
      const preferred = Array.from({ length: count }, (_, i) => (i * 137 + count * 41) % 600);
      for (const available of [100, 480, 720, 1200, 6000]) {
        const widths = allocate(preferred, available);
        const floor = preferred.map(value => Math.max(110, Math.min(420, value)));
        expect(widths.every((value, index) => value >= floor[index]! && value <= 420)).toBe(true);
        const target = Math.max(floor.reduce((sum, value) => sum + value, 0), Math.min(available, count * 420));
        expect(widths.reduce((sum, value) => sum + value, 0)).toBeCloseTo(target, 2);
      }
    }
  });
});

describe('mounted projection sizing', () => {
  afterEach(() => document.body.replaceChildren());

  it.each([
    { preferred: [110, 110], total: 728, widths: [363, 363] },
    { preferred: [110], total: 422, widths: [420] },
    { preferred: [420, 420], total: 842, widths: [420, 420] },
  ])('uses the measured overhung wrapper width without bypassing column bounds ($total)', async ({ preferred, total, widths }) => {
    const wrapper = document.createElement('div');
    wrapper.style.setProperty('--cm-table-column-min', '110px');
    wrapper.style.setProperty('--cm-table-column-max', '420px');
    wrapper.innerHTML = '<table style="border: 1px solid"><colgroup>' +
      '<col>'.repeat(preferred.length) + '</colgroup></table>';
    document.body.append(wrapper);
    const table = wrapper.querySelector('table')!;
    vi.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 728, 100));
    const changed = vi.fn();
    const sizing = attachTableColumnSizing(wrapper, table, changed);
    sizing.refresh(() => preferred);
    await Promise.resolve();
    expect(wrapper.style.getPropertyValue('--cm-table-sized-width')).toBe(total + 'px');
    expect(Array.from(table.querySelectorAll('col'), col => parseFloat(col.style.getPropertyValue('--cm-table-column-width')))).toEqual(widths);
    expect(changed).toHaveBeenCalledTimes(1);
    sizing.dispose();
  });

  it('coalesces content refreshes, reuses preferences on viewport resize and repaints geometry even at equal total width', async () => {
    const wrapper = document.createElement('div');
    wrapper.style.setProperty('--cm-table-column-min', '110px');
    wrapper.style.setProperty('--cm-table-column-max', '420px');
    wrapper.innerHTML = '<table style="border: 1px solid"><colgroup><col><col></colgroup></table>';
    document.body.append(wrapper);
    const table = wrapper.querySelector('table')!;
    let available = 720;
    vi.spyOn(wrapper, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, available, 100));
    const changed = vi.fn();
    const sizing = attachTableColumnSizing(wrapper, table, changed);
    const widths = () => Array.from(table.querySelectorAll('col'), col => parseFloat(col.style.getPropertyValue('--cm-table-column-width')));
    const obsolete = vi.fn(() => [110, 110]);
    const first = vi.fn(() => [420, 110]);
    sizing.refresh(obsolete);
    sizing.refresh(first);
    await Promise.resolve();
    expect(obsolete).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledTimes(1);
    expect(widths()).toEqual([420, 298]);
    expect(wrapper.style.getPropertyValue('--cm-table-sized-width')).toBe('720px');
    expect(changed).toHaveBeenCalledTimes(1);

    sizing.resize();
    expect(changed).toHaveBeenCalledTimes(1);
    sizing.refresh(() => [110, 420]);
    await Promise.resolve();
    expect(widths()).toEqual([298, 420]);
    expect(changed).toHaveBeenCalledTimes(2);
    expect(wrapper.style.getPropertyValue('--cm-table-sized-width')).toBe('720px');

    available = 300;
    sizing.resize();
    expect(widths()).toEqual([110, 420]);
    expect(wrapper.style.getPropertyValue('--cm-table-sized-width')).toBe('532px');
    expect(first).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledTimes(3);

    const disposed = vi.fn(() => [110, 110]);
    sizing.refresh(disposed);
    sizing.dispose();
    await Promise.resolve();
    expect(disposed).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(3);
  });
});
