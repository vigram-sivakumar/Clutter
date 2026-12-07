import type { ImportedIconAsset } from '@core/application/asset/MediaImports';
import type { FolderOperations } from '@core/application/folder/FolderOperations';

/**
 * Whether a folder may be named this. Not allowed: "/" and ":" (macOS: path separator; Finder shows ":" as
 * "/"), the Windows-reserved \ * ? " < > |, the NUL character, and a leading "." (a hidden folder — which
 * also rules out "." and ".."). Checked before resolving or creating the destination.
 */
function isAllowedFolderName(name: string): boolean {
  return !/[/:\\*?"<>|\0]/.test(name) && !name.startsWith('.');
}

const DISALLOWED_FOLDER_NAME_MESSAGE =
  'A folder name can’t contain / : \\ * ? " < > | or start with a period';

/**
 * The New folder dialog's entry point (sidebar and collection views alike): create, then open
 * the result — the same create-then-open shape duplicateAndOpenPage.ts
 * uses for Duplicate. FolderOperations.create() only persists the new
 * folder and returns its id (there is no folder draft lifecycle, unlike
 * PageOperations — see FolderOperations' own doc comment); navigating to
 * it is this entry point's decision, not the operation's. The optional icon and description are
 * written between create and open, so the folder opens already carrying them.
 */
export async function createAndOpenFolder(
  folderOperations: FolderOperations,
  name: string,
  parent: string | null | (() => string | null | Promise<string | null>),
  metadata: {
    readonly icon?: string;
    readonly description?: string;
    /** Staged native file path or URL; the application imports it on confirmation. */
    readonly imageUpload?: { readonly path: string; readonly importImage: (source: string) => Promise<ImportedIconAsset> };
  } = {}
): Promise<void> {
  if (!isAllowedFolderName(name)) {
    throw new Error(DISALLOWED_FOLDER_NAME_MESSAGE);
  }
  const { icon, description, imageUpload } = metadata;
  // Do not create a folder that cannot receive its selected icon. Selection
  // and cancellation themselves never reach this import boundary.
  const imported = imageUpload ? await imageUpload.importImage(imageUpload.path) : undefined;
  const iconImage = imported?.reference;
  imported?.guard.assertCurrent();
  const parentId = typeof parent === 'function' ? await parent() : parent;
  imported?.guard.assertCurrent();
  const id = await folderOperations.create(name, parentId);

  if (icon !== undefined || iconImage !== undefined || description !== undefined) {
    const patch = {
      ...(iconImage !== undefined ? { iconImage } : icon !== undefined ? { icon } : {}),
      ...(description !== undefined ? { description } : {}),
    };
    if (imported) {
      await folderOperations.updateMetadata(id, patch, { guard: imported.guard, expectedIdentity: { icon: null, iconImage: null } });
    } else {
      await folderOperations.updateMetadata(id, patch);
    }
  }

  await folderOperations.open(id);
}
