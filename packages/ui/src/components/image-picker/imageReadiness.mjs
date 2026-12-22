import { LRUCache } from 'lru-cache';

/** Bounded hint of display URLs this window has already decoded, so a remount
 * does not hide an image that is ready. Native load/error stay authoritative. */
export const imageReadiness = new LRUCache({ max: 512 });
