import { createContext } from 'react';
import type { SnapshotService } from './SnapshotService';

/** Borrow the existing Space service; no consumer creates a service.
 * undefined = legacy surface, null = opted-in but not yet attached. */
export type SnapshotConsumer = Pick<SnapshotService, 'getState' | 'getSnapshot' | 'subscribe' | 'request'>;
export const SnapshotConsumerContext = createContext<SnapshotConsumer | null | undefined>(undefined);
