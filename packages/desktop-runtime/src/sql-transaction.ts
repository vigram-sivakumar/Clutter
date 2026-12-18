/** Shared SQLite transaction and uncertain-commit handling. */
export interface SqlConnection {
  exec(sql: string): unknown;
  readonly isTransaction: boolean;
}
export class CommitUnknown extends Error {
  readonly rollbackFailed: boolean;
  constructor(cause: unknown, rollbackFailed: boolean) {
    super('OUTCOME_UNKNOWN', { cause });
    this.rollbackFailed = rollbackFailed;
  }
}
export function atomic<T>(
  db: SqlConnection,
  write: () => T,
  afterCommit?: () => void
): T {
  // Keep the transaction synchronous so commands in different Spaces cannot
  // interleave on the shared connection.
  db.exec('BEGIN EXCLUSIVE');
  let attempted = false;
  try {
    const value = write();
    attempted = true;
    db.exec('COMMIT');
    afterCommit?.();
    return value;
  } catch (e) {
    let failed = false;
    try {
      if (db.isTransaction) db.exec('ROLLBACK');
    } catch {
      failed = true;
    }
    if (attempted || failed) throw new CommitUnknown(e, failed);
    throw e;
  }
}
