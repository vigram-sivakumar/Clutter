import { createContext, useContext } from 'react';

/** UI capability supplied by the active Space; consumers bind the resource
 * they already own, never a mutable active-page lookup after the import. */
export type ResourceIconUpload = (kind: 'page' | 'folder', id: string, path: string) => void;
export const ResourceIconUploadContext = createContext<ResourceIconUpload | undefined>(undefined);
export function useResourceIconUpload() {
  return useContext(ResourceIconUploadContext);
}
