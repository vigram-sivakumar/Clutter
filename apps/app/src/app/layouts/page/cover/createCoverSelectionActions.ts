import type { Application } from '@core/application/Application';
import type { CoverCredit } from '@core/vault/models/PageMetadata';
import { initialCoverLayoutPatch, newCoverPatch } from '@core/application/page/coverPatch';
import { unsplashInitialDisplayUrl } from '@core/integrations/unsplash/unsplashAttribution';
import { waitForImage } from '@shared/helpers/waitForImage';
import type { CoverTarget } from '../../app-layout/CoverNotePicker';

/** One Space-local presentation admission owner. The existing metadata
 * facades still own edits, draft promotion, archive/lock checks and Gate
 * ordering. A newer selection/removal supersedes unadmitted preparation,
 * not a write already accepted by the Persistence Gate. */
export function createCoverSelectionActions(application: Application) {
  const vault = application.vault;
  const pending = new Map<string, symbol>();
  const keyFor = (target: CoverTarget) => `${target.kind}:${target.id}`;

  function canPrepare(target: CoverTarget): boolean {
    if (application.vault !== vault || application.pageOperations.isStructuralEditBlocked(target.id)) return false;
    if (target.kind === 'folder') {
      const folder = application.vault.getFolder(target.id);
      return !!folder && !application.membershipSelector.isSystemFolder(folder) &&
        !application.membershipSelector.isEntityEffectivelyArchived(folder);
    }
    if (application.pageOperations.isNoteLocked(target.id)) return false;
    const page = application.vault.getPage(target.id);
    // A draft has no Vault page. The existing page facade validates the
    // descriptor and owns promotion; do not exclude drafts here.
    return !page || !application.membershipSelector.isEntityEffectivelyArchived(page);
  }

  async function apply(target: CoverTarget, prepare: () => Promise<{ reference: string; credit: CoverCredit | null }>): Promise<boolean> {
    const key = keyFor(target);
    const ticket = Symbol();
    pending.set(key, ticket);
    const isCurrent = () => pending.get(key) === ticket;
    try {
      if (!canPrepare(target)) return false;
      const { reference, credit } = await prepare();
      if (!isCurrent() || !canPrepare(target)) return false;
      const display = application.resolveCoverImageForDisplay(reference);
      if (!display || !await waitForImage(unsplashInitialDisplayUrl(display))) {
        if (!isCurrent() || !canPrepare(target)) return false;
        throw new Error('The image could not be loaded.');
      }
      if (!isCurrent() || !canPrepare(target)) return false;
      if (application.resolveCoverImageForDisplay(reference) !== display) {
        throw new Error('The image is no longer available.');
      }
      const patch = newCoverPatch(reference, credit);
      if (target.kind === 'folder') {
        await application.folderOperations.updateMetadata(target.id, patch);
      } else {
        await application.pageOperations.updateMetadata(target.id, {
          ...patch,
          ...initialCoverLayoutPatch(application.vault.getPage(target.id)?.metadata, application.defaultCoverPosition),
        });
      }
      return isCurrent();
    } catch (error) {
      if (!isCurrent()) return false;
      throw error;
    } finally {
      if (isCurrent()) pending.delete(key);
    }
  }

  return {
    set: (target: CoverTarget, reference: string, credit?: CoverCredit | null) =>
      apply(target, async () => ({ reference, credit: credit ?? application.findCoverCredit(reference) })),
    upload: (target: CoverTarget, sourcePath: string) =>
      apply(target, async () => ({ reference: await application.importCoverAsset(sourcePath), credit: null })),
    async remove(target: CoverTarget): Promise<void> {
      pending.delete(keyFor(target));
      if (!canPrepare(target)) return;
      const patch = { cover: null, coverCredit: null, coverHidden: false, coverPositionAbove: 50, coverPositionSide: 50 } as const;
      if (target.kind === 'folder') await application.folderOperations.updateMetadata(target.id, patch);
      else await application.pageOperations.updateMetadata(target.id, patch);
    },
    cancelPending: () => pending.clear(),
  };
}

export type CoverSelectionActions = ReturnType<typeof createCoverSelectionActions>;
