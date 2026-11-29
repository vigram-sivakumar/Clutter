import { describe, expect, it } from 'vitest';

import { InFlightPaths } from './InFlightPaths';

describe('InFlightPaths', () => {
  it('covers a registered path, what is under it, and nothing else — ignoring case', () => {
    const inFlight = new InFlightPaths();
    inFlight.begin(['/v/Notes/A.md', '/v/Folder']);

    expect(inFlight.covers('/v/Notes/A.md')).toBe(true);
    expect(inFlight.covers('/V/NOTES/a.md')).toBe(true);
    expect(inFlight.covers('/v/Folder/inside/B.md')).toBe(true);
    expect(inFlight.covers('/v/Folder2/B.md')).toBe(false);
    expect(inFlight.covers('/v/Notes/B.md')).toBe(false);
  });

  it('stops covering once released, and release is idempotent', () => {
    const inFlight = new InFlightPaths();
    const first = inFlight.begin(['/v/a.md']);
    const second = inFlight.begin(['/v/a.md']);

    first();
    first();
    expect(inFlight.covers('/v/a.md')).toBe(true);

    second();
    expect(inFlight.covers('/v/a.md')).toBe(false);
  });

  it('whenSettled resolves at once for an uncovered path and waits for a covered one', async () => {
    const inFlight = new InFlightPaths();
    await inFlight.whenSettled(['/v/free.md']);

    const release = inFlight.begin(['/v/busy.md']);
    let settled = false;
    const waiting = inFlight.whenSettled(['/v/other.md', '/v/busy.md']).then(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);

    release();
    await waiting;
    expect(settled).toBe(true);
  });

  it('keeps waiting while another operation still covers the path', async () => {
    const inFlight = new InFlightPaths();
    const first = inFlight.begin(['/v/a.md']);
    const second = inFlight.begin(['/v/a.md']);
    let settled = false;
    const waiting = inFlight.whenSettled(['/v/a.md']).then(() => {
      settled = true;
    });

    first();
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);

    second();
    await waiting;
    expect(settled).toBe(true);
  });
});

describe('InFlightPaths exclusive admission (ADR-083)', () => {
  it.each([
    ['/v/Folder', '/v/Folder/nested/A.md'],
    ['/v/Folder/nested/A.md', '/v/Folder'],
  ])('serializes ancestor and descendant in either order: %s then %s', async (first, second) => {
    const paths = new InFlightPaths();
    const release = await paths.acquire([first]);
    let admitted = false;
    const waiting = paths.acquire([second]).then((end) => {
      admitted = true;
      return end;
    });
    await Promise.resolve();
    expect(admitted).toBe(false);
    release();
    (await waiting)();
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('uses canonical case, Unicode and separator matching and does not confuse prefix siblings', async () => {
    const paths = new InFlightPaths();
    const release = await paths.acquire(['/v/Caf\u00e9//Notes/']);
    let admitted = false;
    const waiting = paths.acquire(['/V/Cafe\u0301/notes/a.md']).then((end) => {
      admitted = true;
      return end;
    });
    const independent = await paths.acquire(['/v/Caf\u00e9/Notes-old/a.md']);
    expect(admitted).toBe(false);
    independent();
    release();
    (await waiting)();
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('allows unrelated sibling files and root-level files to proceed concurrently', async () => {
    const paths = new InFlightPaths();
    const first = await paths.acquire(['/v/a.md']);
    const second = await paths.acquire(['/v/b.md']);
    const third = await paths.acquire(['/v/Notes/a.md']);
    const fourth = await paths.acquire(['/v/Notes/b.md']);
    expect(paths.pendingScopeCount).toBe(4);
    [first, second, third, fourth].forEach((release) => release());
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('claims a complete multi-path scope atomically, not a partial set while waiting', async () => {
    const paths = new InFlightPaths();
    const source = await paths.acquire(['/v/source']);
    let admitted = false;
    const relocation = paths.acquire(['/v/source', '/v/destination']).then((end) => {
      admitted = true;
      return end;
    });
    await Promise.resolve();
    expect(admitted).toBe(false);
    expect(paths.covers('/v/destination')).toBe(false);
    source();
    const release = await relocation;
    expect(paths.covers('/v/source')).toBe(true);
    expect(paths.covers('/v/destination')).toBe(true);
    release();
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('preserves conflicting waiter order while allowing disjoint work to bypass', async () => {
    const paths = new InFlightPaths();
    const source = await paths.acquire(['/v/source']);
    const order: string[] = [];
    const first = paths.acquire(['/v/source', '/v/destination']).then((end) => {
      order.push('relocation');
      return end;
    });
    const second = paths.acquire(['/v/destination/child.md']).then((end) => {
      order.push('child');
      return end;
    });
    const independent = await paths.acquire(['/v/other.md']);
    expect(order).toEqual([]);
    source();
    const releaseFirst = await first;
    expect(order).toEqual(['relocation']);
    releaseFirst();
    const releaseSecond = await second;
    expect(order).toEqual(['relocation', 'child']);
    releaseSecond();
    independent();
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('reserves synchronously before resolving to a caller, including a root subtree', async () => {
    const paths = new InFlightPaths();
    const first = paths.acquire(['/']);
    let admitted = false;
    const second = paths.acquire(['/v/child.md']).then((end) => {
      admitted = true;
      return end;
    });
    const release = await first;
    expect(admitted).toBe(false);
    release();
    (await second)();
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('releases after a failed operation and ignores a repeated release', async () => {
    const paths = new InFlightPaths();
    const first = await paths.acquire(['/v/a.md', '/V/A.md']);
    const next = paths.acquire(['/v/a.md']);
    const run = async () => {
      try {
        throw new Error('write failed');
      } finally {
        first();
      }
    };
    await expect(run()).rejects.toThrow('write failed');
    const second = await next;
    first();
    expect(paths.covers('/v/a.md')).toBe(true);
    second();
    expect(paths.pendingScopeCount).toBe(0);
  });

  it('does not retain scopes after many distinct acquisitions', async () => {
    const paths = new InFlightPaths();
    for (let index = 0; index < 100; index++) {
      const release = await paths.acquire([`/v/${index}.md`]);
      release();
    }
    expect(paths.pendingScopeCount).toBe(0);
  });
});
