import { VaultPath } from '../ingest/VaultPath';

type Release = () => void;
type Scope = readonly string[];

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
 * Migration boundary: begin/whenSettled are the pre-ADR archive observation
 * contract, retained until both production consumers move to acquire. They
 * are NOT exclusive admission; do not mix legacy begin callers and acquire
 * callers as a production concurrency guarantee. Retire them in M2e.2.
 */
export class InFlightPaths {
  private readonly active = new Map<symbol, Scope>();
  private readonly pending: AdmissionRequest[] = [];
  private readonly waiters = new Set<() => void>();

  /** Reserve the complete scope before the promise resolves. Release is idempotent. */
  public acquire(paths: readonly string[]): Promise<Release> {
    const scope = normalizeScope(paths);
    return new Promise<Release>((resolve) => {
      this.pending.push({ paths: scope, resolve });
      this.admitPending();
    });
  }

  /** Legacy observation; to be retired with both Gate/Sync consumers. */
  public begin(paths: readonly string[]): Release {
    return this.register(normalizeScope(paths));
  }

  /** Legacy directional coverage: the path itself or a descendant. */
  public covers(path: string): boolean {
    const target = normalizePath(path);
    for (const entries of this.active.values()) {
      if (entries.some((entry) => contains(entry, target))) {
        return true;
      }
    }
    return false;
  }

  /** Legacy observation only; it does not reserve the observed paths. */
  public async whenSettled(paths: readonly string[]): Promise<void> {
    while (paths.some((path) => this.covers(path))) {
      await new Promise<void>((resolve) => {
        const wake = () => {
          this.waiters.delete(wake);
          resolve();
        };
        this.waiters.add(wake);
      });
    }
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
      for (const wake of [...this.waiters]) wake();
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
