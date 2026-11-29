import { VaultPath } from '../ingest/VaultPath';

type Release = () => void;
type Scope = readonly string[];

/** Only the currently admitted set is usable; discovery can request a wider set before mutation. */
export interface AdmittedScope {
  require(paths: readonly string[]): void;
}

export class ScopeExpansion extends Error {
  constructor(readonly paths: Scope) { super('Filesystem scope must be expanded'); }
}

interface AdmissionRequest {
  readonly paths: Scope;
  readonly resolve: (release: Release) => void;
}

/**
 * ADR-083: shared, in-process admission for Gate and Sync filesystem scopes.
 * Admit all paths atomically, preserve order among conflicting requests and
 * let disjoint work proceed. Callers resolve paths from current identity,
 * revalidate after acquisition and release in finally. No disk or Vault I/O.
 *
 * Discovery-driven Sync operations can expand a scope only by releasing
 * the whole old set and rerunning against fresh state.
 */
export class InFlightPaths {
  private readonly active = new Map<symbol, Scope>();
  private readonly pending: AdmissionRequest[] = [];

  /** Reserve the complete scope before the promise resolves. Release is idempotent. */
  public acquire(paths: readonly string[]): Promise<Release> {
    const scope = normalizeScope(paths);
    return new Promise<Release>((resolve) => {
      this.pending.push({ paths: scope, resolve });
      this.admitPending();
    });
  }

  /** Return the proof of the actual acquired scope to nested reconciliation. */
  public async acquireScope(paths: readonly string[]): Promise<{ scope: AdmittedScope; release: Release }> {
    const required = normalizeScope(paths);
    const releaseLease = await this.acquire(required);
    let released = false;
    return {
      scope: {
        require: next => {
          if (released) throw new Error('Filesystem scope has been released');
          const missing = normalizeScope(next).filter(path => !required.some(parent => contains(parent, path)));
          if (missing.length) throw new ScopeExpansion(missing);
        },
      },
      release: () => {
        if (released) return;
        released = true;
        releaseLease();
      },
    };
  }

  /**
   * For read/reconcile work whose true endpoints may be discovered from
   * disk. require() must run before inspecting/mutating the newly found
   * endpoint. Restart the reconciliation after releasing the entire lease,
   * never wait while holding a partial set.
   */
  public async runScoped<T>(
    paths: readonly string[],
    operation: (scope: AdmittedScope) => Promise<T>
  ): Promise<T> {
    let required = normalizeScope(paths);
    for (;;) {
      const { scope, release } = await this.acquireScope(required);
      try {
        return await operation(scope);
      } catch (error) {
        if (!(error instanceof ScopeExpansion)) throw error;
        required = normalizeScope([...required, ...error.paths]);
      } finally {
        release();
      }
    }
  }

  /** Directional observation for diagnostics/tests, not an admission check. */
  public covers(path: string): boolean {
    const target = normalizePath(path);
    for (const entries of this.active.values()) {
      if (entries.some((entry) => contains(entry, target))) return true;
    }
    return false;
  }

  /** Active and waiting scopes, for cleanup verification. */
  public get pendingScopeCount(): number {
    return this.active.size + this.pending.length;
  }

  private register(paths: Scope): Release {
    const token = Symbol('in-flight');
    this.active.set(token, paths);
    return () => {
      if (!this.active.delete(token)) return;
      this.admitPending();
    };
  }

  private admitPending(): void {
    // An earlier blocked request reserves no active paths, but later
    // conflicting requests must not jump its place in the admission queue.
    const earlierBlocked: Scope[] = [];
    for (let index = 0; index < this.pending.length;) {
      const request = this.pending[index]!;
      const conflictsActive = [...this.active.values()].some((scope) => overlaps(scope, request.paths));
      const conflictsEarlier = earlierBlocked.some((scope) => overlaps(scope, request.paths));
      if (conflictsActive || conflictsEarlier) {
        earlierBlocked.push(request.paths);
        index++;
        continue;
      }

      this.pending.splice(index, 1);
      // Install synchronously before waking the caller or examining any
      // later request: there is no check-then-acquire window.
      request.resolve(this.register(request.paths));
    }
  }
}

function normalizePath(path: string): string {
  return VaultPath.caseInsensitiveKey(VaultPath.normalizeForMatch(path));
}

function normalizeScope(paths: readonly string[]): Scope {
  return [...new Set(paths.map(normalizePath))];
}

function contains(ancestor: string, path: string): boolean {
  return ancestor === path || ancestor === '/' || VaultPath.isDescendantOf(path, ancestor);
}

function overlaps(a: Scope, b: Scope): boolean {
  return a.some((left) => b.some((right) => contains(left, right) || contains(right, left)));
}
