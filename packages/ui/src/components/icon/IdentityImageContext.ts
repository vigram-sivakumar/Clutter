import { createContext } from 'react';

/** A Space supplies its existing indexed image resolver. Shared UI never
 * constructs filesystem URLs or reads the Vault. */
export type ResolveIdentityImage = (reference: string) => string | null;
export const IdentityImageContext = createContext<ResolveIdentityImage>(() => null);
