import { useSyncExternalStore } from 'react';
import type { EffectivePageState } from '../../core/application/page/EffectivePageState';

export function useEffectivePageState(
  effectivePageState: EffectivePageState
): EffectivePageState {
  useSyncExternalStore(effectivePageState.subscribe, effectivePageState.getSnapshot);
  return effectivePageState;
}
