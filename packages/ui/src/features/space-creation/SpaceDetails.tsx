import React, { useEffect, useRef, useState } from 'react';
import type { SpaceAvatarInput } from '@clutter/core';
import { Button } from '../../components/button/Button.jsx';
import { RoundIconButton } from '../../components/button/RoundIconButton';
import { SettingsEntry } from '../../components/settings-entry/SettingsEntry';
import { Input } from '../../components/input/Input.jsx';
import { InlineMessage } from '../../components/inline-message/InlineMessage.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { IconPicker } from '../../components/icon-picker/IconPicker.jsx';
import { SpaceAvatar } from '../../components/space-avatar/SpaceAvatar';
import { avatarInput, type AvatarPreview } from '../../components/space-avatar/spaceAvatarInput';

export type SaveSpace = (
  name: string, operationId: string, avatar?: SpaceAvatarInput | null
) => Promise<string | { error: string; created: true } | void>;

export function SpaceDetails({ onSave, onBack, onClose }: {
  onSave: SaveSpace;
  onBack?: () => void;
  onClose?: () => void;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const attempt = useRef<{
    name: string; avatar: AvatarPreview | null | undefined; operationId: string;
  }>();
  const inApp = onClose !== undefined;
  const [name, setName] = useState('');
  const [draftAvatar, setDraftAvatar] = useState<AvatarPreview | null>();
  const [created, setCreated] = useState(false);
  const avatar = draftAvatar ?? undefined;
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const displayName = name.trim();
  const showAvatar = Boolean(avatar || displayName);

  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (draftAvatar?.type === 'image' && draftAvatar.file)
      return () => URL.revokeObjectURL(draftAvatar.src);
  }, [draftAvatar]);

  function changeAvatar(next: AvatarPreview | null) {
    setDraftAvatar(next);
    setAvatarPickerOpen(false);
  }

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
      if (attempt.current?.name !== displayName || attempt.current.avatar !== draftAvatar)
        attempt.current = { name: displayName, avatar: draftAvatar, operationId: crypto.randomUUID() };
      const input = draftAvatar === undefined ? undefined : await avatarInput(draftAvatar);
      const result = await onSave(displayName, attempt.current.operationId, input);
      if (typeof result === 'string') setActionError(result);
      else if (result) {
        setCreated(true);
        setActionError(result.error);
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Couldn’t save the space. Try again.');
    } finally {
      submitting.current = false;
      setIsCreating(false);
    }
  }

  return (
    <>
      <form className="space-details" onSubmit={(event) => { event.preventDefault(); void handleCreate(); }}>
        <div className="space-details__title">
          {onBack && (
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
          )}
          {inApp && (
            <>
              <h2 className="space-details__modal-title">New space</h2>
              <RoundIconButton icon="dismiss" aria-label="Close" onClick={onClose} disabled={isCreating} />
            </>
          )}
        </div>

        <div className="space-details__main">
          <SettingsEntry
            className={isShaking ? 'space-details__name--shake' : undefined}
            onAnimationEnd={() => setIsShaking(false)}
            description="Space name"
            labelFor="space-details-name"
            error={inApp ? undefined : actionError ?? undefined}
            footer={
              <Input
                id="space-details-name"
                ref={nameInputRef}
                className="space-details__input"
                hasBackground={false}
                hasBorder={false}
                value={name}
                disabled={isCreating}
                readOnly={created}
                aria-invalid={isShaking || (!inApp && actionError !== null)}
                onChange={(event) => {
                  setName(event.target.value);
                  setActionError(null);
                }}
              />
            }
            trailing={showAvatar && (
              <button
                ref={avatarRef}
                type="button"
                className="space-details__avatar-picker icon-picker-trigger"
                aria-label="Change avatar"
                aria-haspopup="dialog"
                aria-expanded={avatarPickerOpen}
                onClick={() => setAvatarPickerOpen(true)}
                disabled={isCreating || created}
              >
                <span className="icon-picker-trigger__visual" aria-hidden="true">
                  <SpaceAvatar avatar={avatar} name={displayName} />
                </span>
              </button>
            )}
          />
          {inApp && actionError && <InlineMessage>{actionError}</InlineMessage>}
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
      <IconPicker
        anchorRef={avatarRef}
        open={showAvatar && avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        hasIcon={avatar !== undefined}
        removeLabel="Remove avatar"
        onSelect={(emoji) => changeAvatar({ type: 'emoji', emoji })}
        onSelectImage={(image, file) => changeAvatar({ type: 'image', src: image.src, file })}
        onRemove={() => changeAvatar(null)}
      />
    </>
  );
}
