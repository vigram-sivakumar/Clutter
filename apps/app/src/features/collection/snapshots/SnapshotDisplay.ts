import type { SnapshotImage } from './SnapshotScheduler';

/** Borrowed read-only presentation identity. Only the Space owner may
 * revoke the URL; consumers never create their own Blob. */
export interface SnapshotDisplay {
  readonly url: string;
}

export interface SnapshotDisplayResource {
  readonly presentation: SnapshotDisplay;
  preload(): Promise<void>;
  releaseDecoded(): void;
  dispose(): void;
}

/** Browser adapter; the service owns the encoded and decoded budgets.
 * Retaining the preloaded Image keeps the same resource hot across views. */
export function createSnapshotDisplay(image: SnapshotImage): SnapshotDisplayResource {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(image.png)], { type: 'image/png' }));
  let retained: HTMLImageElement | undefined;
  let disposed = false;
  const releaseDecoded = () => {
    const previous = retained;
    retained = undefined;
    previous?.removeAttribute('src');
  };
  return {
    presentation: { url },
    async preload() {
      if (disposed) throw new Error('Snapshot display disposed');
      releaseDecoded();
      const element = new Image();
      retained = element;
      element.src = url;
      await element.decode();
      if (retained !== element || disposed) throw new Error('Snapshot display decode superseded');
      if (!element.naturalWidth || element.naturalWidth !== image.width || element.naturalHeight !== image.height) {
        throw new Error('Unexpected decoded snapshot dimensions');
      }
    },
    releaseDecoded,
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseDecoded();
      URL.revokeObjectURL(url);
    },
  };
}
