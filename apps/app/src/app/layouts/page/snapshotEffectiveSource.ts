import type { EffectivePageState, BodySnapshot } from '@core/application/page/EffectivePageState';
import type { Vault } from '@core/vault/models/Vault';
import type { PreparedSnapshot, SnapshotSource } from '@features/collection/snapshots/SnapshotSource';

/** Bind to the existing effective state, not to another watcher or note
 * registry. Actual resolver/dependency collection is injected at this seam;
 * it must use the existing editor resolvers and prove complete evidence.
 */
export function createEffectiveSnapshotSource(
  effective: EffectivePageState,
  vault: Vault,
  prepare: (root: BodySnapshot, signal: AbortSignal) => Promise<PreparedSnapshot>,
): SnapshotSource {
  return {
    getRoot: id => effective.getBodySnapshot(id),
    isRootCurrent: root => effective.isBodySnapshotCurrent(root as BodySnapshot),
    isRootDurable: root => effective.isBodySnapshotCurrent(root as BodySnapshot) && vault.getPage(root.pageId)?.source.markdown === root.markdown,
    subscribe: listener => effective.subscribe(listener),
    async prepare(root, signal) {
      const prepared = await prepare(root as BodySnapshot, signal);
      return {
        job: prepared.job,
        fingerprint: prepared.fingerprint,
        verifyMedia: prepared.verifyMedia,
        releaseMedia: prepared.releaseMedia,
        validate() {
          const proof = prepared.validate();
          const current = effective.isBodySnapshotCurrent(root as BodySnapshot) && proof.current;
          // A draft or a live body differing from installed durable Markdown
          // cannot acquire persistent pixel storage. The producer must
          // independently prove all other inputs, including embedded bodies,
          // metadata/labels, tags, media bytes and appearance.
          const durable = vault.getPage(root.pageId)?.source.markdown === root.markdown;
          return { current, durable: current && durable && proof.durable };
        },
      };
    },
  };
}
