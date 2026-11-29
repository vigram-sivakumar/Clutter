import { describe, expect, it } from 'vitest';
import { DocumentRegistry } from './DocumentRegistry';
import { DocumentState } from './DocumentState';

describe('DocumentRegistry.close', () => {
  it('disposes the session before removing it from the registry', () => {
    const registry = new DocumentRegistry();
    const session = registry.open('page-1', '# Hello');

    expect(session.state).toBe(DocumentState.Clean);

    registry.close('page-1');

    expect(session.state).toBe(DocumentState.Disposed);
  });

  it('removes the session from the registry, as before', () => {
    const registry = new DocumentRegistry();
    registry.open('page-1', '# Hello');

    registry.close('page-1');

    expect(registry.get('page-1')).toBeUndefined();
    expect(registry.isOpen('page-1')).toBe(false);
  });

  it('is a no-op when no session exists for the id', () => {
    const registry = new DocumentRegistry();

    expect(() => registry.close('missing-page')).not.toThrow();
    expect(registry.isOpen('missing-page')).toBe(false);
  });

  it('a second close for the same id is a no-op — the session stays Disposed, not re-notified', () => {
    const registry = new DocumentRegistry();
    const session = registry.open('page-1', '# Hello');

    registry.close('page-1');
    expect(session.state).toBe(DocumentState.Disposed);

    let notifications = 0;
    session.subscribe(() => {
      notifications += 1;
    });

    registry.close('page-1');

    expect(session.state).toBe(DocumentState.Disposed);
    expect(notifications).toBe(0);
  });

  it('disposing one session does not affect another open session', () => {
    const registry = new DocumentRegistry();
    const sessionA = registry.open('page-a', '# A');
    const sessionB = registry.open('page-b', '# B');

    registry.close('page-a');

    expect(sessionA.state).toBe(DocumentState.Disposed);
    expect(sessionB.state).toBe(DocumentState.Clean);
    expect(registry.isOpen('page-b')).toBe(true);
  });
});

describe('DocumentRegistry.clear', () => {
  it('disposes every open session before removing them', () => {
    const registry = new DocumentRegistry();
    const sessionA = registry.open('page-a', '# A');
    const sessionB = registry.open('page-b', '# B');
    const sessionC = registry.open('page-c', '# C');

    registry.clear();

    expect(sessionA.state).toBe(DocumentState.Disposed);
    expect(sessionB.state).toBe(DocumentState.Disposed);
    expect(sessionC.state).toBe(DocumentState.Disposed);
  });

  it('removes every session from the registry, as before', () => {
    const registry = new DocumentRegistry();
    registry.open('page-a', '# A');
    registry.open('page-b', '# B');

    registry.clear();

    expect(registry.size).toBe(0);
    expect(registry.isOpen('page-a')).toBe(false);
    expect(registry.isOpen('page-b')).toBe(false);
  });

  it('is a no-op on an empty registry', () => {
    const registry = new DocumentRegistry();

    expect(() => registry.clear()).not.toThrow();
    expect(registry.size).toBe(0);
  });
});

describe('DocumentRegistry: membership observation (ADR-080)', () => {
  it('notifies settled membership once per real transition, including one clear', () => {
    const registry = new DocumentRegistry();
    const snapshots: string[][] = [];
    const unsubscribe = registry.subscribe(() => {
      snapshots.push(registry.getAll().map(session => session.id));
      expect(registry.getAll().every(session => session.state !== DocumentState.Disposed)).toBe(true);
    });
    const a = registry.open('a', 'first');
    expect(registry.open('a', 'ignored')).toBe(a);
    registry.open('b', '');
    registry.close('missing');
    registry.close('a');
    expect(a.state).toBe(DocumentState.Disposed);
    expect(registry.open('a', 'replacement')).not.toBe(a);
    registry.clear();
    registry.clear();
    expect(snapshots).toEqual([['a'], ['a', 'b'], ['b'], ['b', 'a'], []]);
    unsubscribe();
    registry.open('c', '');
    expect(snapshots).toHaveLength(5);
  });

  it('keeps direct terminal disposal notifications before the membership event', () => {
    const registry = new DocumentRegistry();
    const session = registry.open('a', '');
    const events: string[] = [];
    session.subscribe(() => {
      expect(session.state).toBe(DocumentState.Disposed);
      expect(registry.get('a')).toBe(session);
      events.push('disposed');
    });
    registry.subscribe(() => {
      expect(registry.get('a')).toBeUndefined();
      events.push('removed');
    });
    registry.close('a');
    expect(events).toEqual(['disposed', 'removed']);
  });
});
