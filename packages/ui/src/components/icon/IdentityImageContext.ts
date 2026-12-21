import { createContext } from 'react';

/** The caller supplies a resolved source: undefined is pending, null unavailable.
 * Shared controls never authorise references or construct storage URLs. */
export type ResolveIdentityImage = (reference: string) => string | null | undefined;
export const IdentityImageContext = createContext<ResolveIdentityImage>(() => null);
