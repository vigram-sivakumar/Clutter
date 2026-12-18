import React, { useState } from 'react';
import { Dialog } from '../../components/dialog/Dialog';
import { SpaceDetails } from './SpaceDetails';
import { WelcomeScreen } from './WelcomeScreen';

export function WelcomeScreenDialog({ onCreate }: { onCreate: (name: string) => Promise<void> }) {
  const [showDetails, setShowDetails] = useState(false);
  return (
    // The default tinted backdrop is the one scrim over the app frame's background image. It also covers
    // the frame's own drag strip; the overlay's backdrop carries one (its default), so the window moves from
    // the top edge.
    <Dialog aria-label={!showDetails ? 'Welcome' : 'New space'}
      key={!showDetails ? 'welcome' : 'details'}
      className="welcome-dialog"
      open
      onClose={() => {}}
      dismissible={false}
      size="large"
    >
      {!showDetails ? (
        <WelcomeScreen onCreateSpace={() => setShowDetails(true)} />
      ) : (
        <SpaceDetails onCreate={onCreate} onBack={() => setShowDetails(false)} />
      )}
    </Dialog>
  );
}
