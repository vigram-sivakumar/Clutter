/** What saving the folder edit dialog changes, as the `update` that `model.updateFolder` takes, or undefined when nothing
 * changed. `icon` is the dialog's choice (undefined: untouched); `avatarInput` turns it into the saved icon. One place, for the
 * sidebar's Edit and the folder cards' Edit, so both write the same patch through the same command. */
export function folderEditUpdate(original, name, icon, description, avatarInput) {
  const patch = {};
  if (original.name !== name) patch.name = name;
  if ((original.description ?? null) !== description) patch.description = description;
  if (icon !== undefined) patch.icon = icon;
  if (!Object.keys(patch).length) return undefined;
  return async () => ({ ...patch, ...(icon !== undefined ? { icon: await avatarInput(icon) } : {}) });
}
