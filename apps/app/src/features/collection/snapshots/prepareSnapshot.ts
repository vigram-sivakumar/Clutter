import { collectSnapshotObservations } from './collectSnapshotObservations';
import { fingerprintSnapshot, type PreparedSnapshot, type SnapshotRoot } from './SnapshotSource';
import type { SnapshotResolvers } from './SnapshotRenderSurface';
import type { SnapshotRenderJob } from './SnapshotRenderJob';
import { freezeSnapshotMedia, type ReadSnapshotMedia, type StageSnapshotMedia } from './snapshotMedia';
import type { SnapshotEnvironment, SnapshotBuildIdentity } from './snapshotEnvironment';

interface Options {
  readonly effective: SnapshotResolvers;
  readonly durable: SnapshotResolvers;
  readonly readEnvironment: () => SnapshotEnvironment;
  readonly readBuild: () => Promise<SnapshotBuildIdentity>;
  readonly isPageDurable: (pageId: string) => boolean;
  readonly resourceVersion: () => number;
  readonly readMedia: ReadSnapshotMedia;
  readonly stageMedia?: StageSnapshotMedia;
}

/** Any image/PDF input still requires the native media acceptance gate
 * before disk admission, even if its local byte proof is available. */
export function hasSnapshotMedia(job: SnapshotRenderJob): boolean {
  return job.images.length > 0 ||
    job.embedImages.some(([, value]) => value.status === 'image') ||
    job.embedPdfs.some(([, value]) => value.status === 'pdf') ||
    job.wikiLinks.some(([, value]) => value.status === 'resolved' && !!(value.previewUrl || value.iconUrl)) ||
    job.pageEmbeds.some(([, value]) => value.status === 'resolved' && !!value.iconUrl);
}

/** Complete semantic transport for the existing resolvers, with explicit
 * conservative disk admission. Root provenance is added by the existing
 * effective-source adapter, not by a second revision registry.
 */
export async function prepareSnapshot(
  root: SnapshotRoot, signal: AbortSignal, options: Options,
): Promise<PreparedSnapshot> {
  const assertLive = () => {
    if (signal.aborted) throw new Error('Snapshot preparation cancelled');
  };
  assertLive();
  const environment = options.readEnvironment();
  const environmentKey = JSON.stringify(environment);
  const resources = options.resourceVersion();
  const effective = collectSnapshotObservations(root.pageId, root.markdown, options.effective);
  const job: SnapshotRenderJob = {
    pageId: root.pageId, markdown: root.markdown,
    theme: environment.theme, appearance: environment.appearance,
    ...effective.observations,
  };
  const media = hasSnapshotMedia(job);
  const pageIds = new Set<string>([root.pageId]);
  for (const [, value] of job.wikiLinks) {
    if (value.status === 'resolved' && value.pageId) pageIds.add(value.pageId);
  }
  for (const [, value] of job.pageEmbeds) {
    if (value.status === 'resolved' || value.status === 'unresolved-heading') pageIds.add(value.pageId);
  }
  // Compare the actual same resolver owners with effective reads omitted.
  // A live label, tag casing or heading which differs from durable state
  // makes the image memory-only even if the root body itself was saved.
  const durable = collectSnapshotObservations(root.pageId, root.markdown, options.durable);
  const equalDurable = JSON.stringify(durable.observations) === JSON.stringify(effective.observations);
  const frozen = await freezeSnapshotMedia(job, options.readMedia, signal, options.stageMedia);
  try {
  assertLive();
  const build = await options.readBuild();
  assertLive();
  const fingerprint = await fingerprintSnapshot(job, build.identity, [
    environmentKey,
    ...frozen.identity,
    // Resource epoch rejects accepted resource changes during this job.
    // Not a persistent content identity: the digest above owns that.
    ...(media ? ['resource-epoch:' + resources] : []),
  ]);
  assertLive();
  return {
    job: { ...job, frozenMedia: frozen.entries }, fingerprint,
    verifyMedia: frozen.verify,
    releaseMedia: frozen.release,
    validate() {
      const current = JSON.stringify(options.readEnvironment()) === environmentKey &&
        (!media || resources === options.resourceVersion()) &&
        effective.matchesCurrent();
      return {
        current,
        durable: current && build.persistent && !media && equalDurable &&
          durable.matchesCurrent() && [...pageIds].every(options.isPageDurable),
      };
    },
  };
  } catch (error) {
    await frozen.release?.();
    throw error;
  }
}
