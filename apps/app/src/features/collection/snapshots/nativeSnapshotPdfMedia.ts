import { invoke } from '@tauri-apps/api/core';
import type { StageSnapshotPdfs, StagedSnapshotPdfs } from './snapshotMedia';

/** Only main invokes the stage commands. Hidden PDF readers use the
 * job-scoped range protocol and have no native invocation permission. */
export const stageNativeSnapshotPdfs: StageSnapshotPdfs = async (urls, signal) => {
  if (signal.aborted) throw new Error('Snapshot PDF cancelled');
  let resetting: Promise<unknown> | undefined;
  const abort = () => { resetting ??= invoke('snapshot_reset').catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  let staged: StagedSnapshotPdfs | undefined;
  try {
    staged = await invoke<StagedSnapshotPdfs>('snapshot_pdf_stage', { urls });
    if (signal.aborted) throw new Error('Snapshot PDF cancelled');
    const id = staged.id;
    return {
      ...staged,
      async verify(current) {
        if (current.aborted) throw new Error('Snapshot PDF cancelled');
        const cancel = () => { resetting ??= invoke('snapshot_reset').catch(() => {}); };
        current.addEventListener('abort', cancel, { once: true });
        try {
          await invoke('snapshot_pdf_verify', { id });
          if (current.aborted) throw new Error('Snapshot PDF cancelled');
        } finally {
          current.removeEventListener('abort', cancel);
          await resetting;
        }
      },
      async release() { await invoke('snapshot_pdf_release', { id }); },
    };
  } catch (error) {
    if (staged) await invoke('snapshot_pdf_release', { id: staged.id });
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    await resetting;
  }
};
