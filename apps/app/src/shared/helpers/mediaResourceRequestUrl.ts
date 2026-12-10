/** A request-only cache discriminator for a known local resource observation.
 * Tauri 2.11.5 asset.rs resolves and scope-checks the percent-decoded URI
 * path independently of the query. Preserve that exact encoded path and
 * do not touch external, snapshot, data or blob transports.
 * This is not an immutable byte snapshot or an authorization token. */
export function mediaResourceRequestUrl(url: string, resourceKey?: string): string {
  if (resourceKey === undefined) return url;
  // convertFileSrc uses asset://localhost on macOS and asset.localhost
  // HTTP(S) on Windows/Android. Never accept arbitrary hosts or schemes.
  if (!/^(?:asset:\/\/localhost|https?:\/\/asset\.localhost)\//.test(url)) return url;
  // The platform adapter emits a bare percent-encoded path. Reject
  // noncanonical decorated inputs rather than reinterpret their contents.
  if (url.includes('?') || url.includes('#')) return url;
  return url + '?clutter_media_revision=' + encodeURIComponent(resourceKey);
}
