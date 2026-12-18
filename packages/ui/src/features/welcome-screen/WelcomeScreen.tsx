import React from 'react';
import { SettingsEntry } from '../../components/settings-entry/SettingsEntry';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

export function WelcomeScreen({ onCreateSpace }: { onCreateSpace: () => void }) {
  return (
    <div className="welcome-screen">
      <div className="welcome__title-section">
        <span className="welcome__title">Let’s create a space</span>
        <span className="welcome__description">
          Bring everything together, and organize your space
          <br />
          just the way you like
        </span>
      </div>
      <div className="space-option">
        <SettingsEntry
          title="Create a new space"
          description="We’ll create a new space for you"
          trailing={
            <button type="button" className="icon-badge welcome__action" aria-label="Create a new space" onClick={onCreateSpace}>
              <AppIcon icon="arrowRight" strokeWidth={1.6} />
            </button>
          }
          onClick={onCreateSpace}
        />
      </div>
    </div>
  );
}
