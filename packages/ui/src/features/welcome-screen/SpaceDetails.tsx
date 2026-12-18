import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { SettingsEntry } from '../../components/settings-entry/SettingsEntry';
import { Input } from '../../components/input/Input.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

export function SpaceDetails({ onCreate, onBack }: {
  onCreate: (name: string) => Promise<void>;
  onBack: () => void;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [name, setName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const displayName = name.trim();
  const avatarInitial = Array.from(displayName)[0]?.toUpperCase();

  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  async function handleCreate() {
    if (submitting.current) return;
    setActionError(null);
    if (!displayName) {
      setIsShaking(true);
      nameInputRef.current?.focus();
      return;
    }
    submitting.current = true;
    setIsCreating(true);
    try {
      await onCreate(displayName);
    } catch {
      setActionError('Couldn’t create the space. Try again.');
    } finally {
      submitting.current = false;
      setIsCreating(false);
    }
  }

  return (
    <form className="space-details" onSubmit={(event) => { event.preventDefault(); void handleCreate(); }}>
      <div className="space-details__title">
        <Button
          className="space-details__back"
          variant="ghost"
          interaction="subtle"
          leading={<span className="icon-badge"><AppIcon icon="arrowLeft" /></span>}
          onClick={onBack}
          disabled={isCreating}
        >
          Go back
        </Button>
      </div>

      <div className="space-details__main">
        <SettingsEntry
          className={isShaking ? 'space-details__name--shake' : undefined}
          onAnimationEnd={() => setIsShaking(false)}
          description="Space name"
          labelFor="space-details-name"
          error={actionError ?? undefined}
          footer={
            <Input
              id="space-details-name"
              ref={nameInputRef}
              className="space-details__input"
              hasBackground={false}
              hasBorder={false}
              value={name}
              disabled={isCreating}
              aria-invalid={isShaking || actionError !== null}
              onChange={(event) => {
                setName(event.target.value);
                setActionError(null);
              }}
            />
          }
          trailing={avatarInitial && <span className="space-details__avatar-picker" aria-hidden="true">{avatarInitial}</span>}
        />
        <Button
          className="space-details__button"
          variant="primary"
          disabled={isCreating}
          type="submit"
        >
          {isCreating ? 'Creating…' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
