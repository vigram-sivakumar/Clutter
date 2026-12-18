export function purgeSpaceFiles(
  directory: string,
  spaceId: string,
  legacyJournal: boolean,
  assets: readonly string[],
  isShared: (hash: string) => boolean
): void;
