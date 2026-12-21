/** Diagnostics observes failures; it never changes command admission or replies. */
export type CommandIdentity = Partial<Record<'method' | 'spaceId' | 'pageId' | 'folderId' | 'operationId', string>>;
export type CommandFailureObserver = (failure: { command: CommandIdentity; error: unknown }) => void;
export function commandIdentity(value: unknown): CommandIdentity {
  if (!value || typeof value !== 'object') return {};
  const input = value as Record<string, unknown>;
  return Object.fromEntries(['method', 'spaceId', 'pageId', 'folderId', 'operationId'].flatMap(key =>
    typeof input[key] === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(input[key]) ? [[key, input[key]]] : []));
}
export function reportCommandFailure(observer: CommandFailureObserver | undefined, value: unknown, error: unknown): void {
  try { observer?.({ command: commandIdentity(value), error }); } catch { /* Reporting cannot affect a command. */ }
}
