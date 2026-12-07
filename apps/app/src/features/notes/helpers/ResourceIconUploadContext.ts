import { createContext, useContext } from 'react';

/** UI capability supplied by the active Space; consumers bind the resource
 * they already own, never a mutable active-page lookup after the import. */
export type ResourceIconUpload = (kind: 'page' | 'folder', id: string, source: string) => void;
/** Immediate picker actions report failures through the same UI adapter.
 * Dialog submissions deliberately call the awaited Application operation instead,
 * so the dialog can remain open and present its own error. */
export function createResourceIconUpload(
  application: { setResourceIconFromUpload(kind: 'page' | 'folder', id: string, path: string): Promise<void> },
  fail?: (title: string, error: unknown) => void
): ResourceIconUpload {
  return (kind, id, path) => {
    void application.setResourceIconFromUpload(kind, id, path)
      .catch((error: unknown) => fail?.('Couldn’t change the icon', error));
  };
}
export const ResourceIconUploadContext = createContext<ResourceIconUpload | undefined>(undefined);
export function useResourceIconUpload() {
  return useContext(ResourceIconUploadContext);
}
