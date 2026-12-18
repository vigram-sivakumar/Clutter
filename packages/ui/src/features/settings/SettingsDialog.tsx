import React, { type RefObject } from 'react';
import { Dialog } from '../../components/dialog/Dialog';
import { Settings, type SettingsProps } from './Settings';

export function SettingsDialog({ returnFocusRef, ...props }: SettingsProps & {
  returnFocusRef: RefObject<HTMLElement>;
}) {
  return (
    <Dialog aria-label="Settings" open onClose={props.onClose}
      className="settings-dialog" returnFocusRef={returnFocusRef}>
      <Settings {...props} />
    </Dialog>
  );
}
