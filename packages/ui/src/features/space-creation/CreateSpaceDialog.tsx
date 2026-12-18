import React, { useState } from 'react';
import type { RefObject } from 'react';
import { Dialog } from '../../components/dialog/Dialog';
import { WelcomeScreen } from '../welcome-screen/WelcomeScreen';
import { SpaceDetails, type SaveSpace } from './SpaceDetails';

type CreateSpaceDialogProps = { onSave: SaveSpace } & (
  | { variant: 'welcome' }
  | { variant: 'in-app'; onClose: () => void; returnFocusRef: RefObject<HTMLElement> }
);

export function CreateSpaceDialog(props: CreateSpaceDialogProps) {
  const [showDetails, setShowDetails] = useState(false);
  const inApp = props.variant !== 'welcome';
  const showWelcome = !inApp && !showDetails;

  return (
    <Dialog
      key={showWelcome ? 'welcome' : 'details'}
      aria-label={showWelcome ? 'Welcome' : 'New space'}
      className={inApp ? undefined : 'welcome-dialog'}
      open
      onClose={inApp ? props.onClose : () => {}}
      returnFocusRef={inApp ? props.returnFocusRef : undefined}
      dismissible={false}
      scrim={inApp ? 'strong' : undefined}
      size={showWelcome ? 'large' : 'medium'}
    >
      {showWelcome ? <WelcomeScreen onCreateSpace={() => setShowDetails(true)} /> : (
        <SpaceDetails
          onSave={props.onSave}
          onBack={inApp ? undefined : () => setShowDetails(false)}
          onClose={inApp ? props.onClose : undefined}
        />
      )}
    </Dialog>
  );
}
