import { invoke } from '@tauri-apps/api/core';
import type { StageSnapshotMedia, StagedSnapshotMedia } from './snapshotMedia';

/** Only main invokes the stage commands. Hidden media readers use the
 * job-scoped range protocol and have no native invocation permission. */
export const stageNativeSnapshotMedia: StageSnapshotMedia = async (requests, signal) => {
  if (signal.aborted) throw new Error('Snapshot media cancelled');
  let resetting: Promise<unknown> | undefined;
  const abort = () => { resetting ??= invoke('snapshot_reset').catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  let staged: StagedSnapshotMedia | undefined;
  try {
    staged = await invoke<StagedSnapshotMedia>('snapshot_media_stage', { requests });
    if (signal.aborted) throw new Error('Snapshot media cancelled');
    const id = staged.id;
    return {
      ...staged,
      async verify(current) {
        if (current.aborted) throw new Error('Snapshot media cancelled');
        const cancel = () => { resetting ??= invoke('snapshot_reset').catch(() => {}); };
        current.addEventListener('abort', cancel, { once: true });
        try {
          await invoke('snapshot_media_verify', { id });
          if (current.aborted) throw new Error('Snapshot media cancelled');
        } finally {
          current.removeEventListener('abort', cancel);
          await resetting;
        }
      },
      async release() { await invoke('snapshot_media_release', { id }); },
    };
  } catch (error) {
    if (staged) await invoke('snapshot_media_release', { id: staged.id });
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    await resetting;
  }
};
