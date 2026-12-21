import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { SpaceAvatarInput } from '@clutter/core';
import { Button } from '../../../components/button/Button.jsx';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Dialog } from '../../../components/dialog/Dialog';
import { Confirmation } from '../../../components/confirmation/Confirmation';
import { IconPicker } from '../../../components/icon-picker/IconPicker.jsx';
import { Input } from '../../../components/input/Input.jsx';
import { InlineMessage } from '../../../components/inline-message/InlineMessage.jsx';
import { SettingsEntry } from '../../../components/settings-entry/SettingsEntry';
import { useToast } from '../../../components/toast/ToastProvider';
import { avatarInput, type AvatarPreview } from '../../../components/space-avatar/spaceAvatarInput';
import { SettingsSection } from '../settings-section/SettingsSection';
import { SettingsGroup } from '../settings-group/SettingsGroup';

interface SpacePageProps {
  spaceId: string;
  name: string;
  avatar: ReactNode;
  hasAvatar: boolean;
  onRename: (name: string, operationId: string) => Promise<string | void>;
  onDelete: (confirmationName: string, operationId: string) => Promise<string | void>;
  onChangeAvatar: (operationId: string, avatar: SpaceAvatarInput | null) => Promise<string | void>;
}

export function SpacePage({ spaceId, name, avatar, hasAvatar, onChangeAvatar, onRename, onDelete }: SpacePageProps) {
  const nameId = useId();
  const confirmationRef = useRef<HTMLInputElement>(null);
  const [confirmationRejected, setConfirmationRejected] = useState(false);
  const [confirmationName, setConfirmationName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(name);
  const [editing, setEditing] = useState(false);
  const [confirmingDeletion, setConfirmingDeletion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const operation = useRef<{ value: string; id: string }>();
  const trimmed = draft.trim();

  async function copySpaceId() {
    try {
      await navigator.clipboard.writeText(spaceId);
      toast.show({ title: 'Space ID copied to clipboard', leading: <AppIcon icon="copy" /> });
    } catch {
      toast.show({ title: 'Couldn’t copy the space ID. Try again.', type: 'danger', leading: <AppIcon icon="copy" /> });
    }
  }

  useEffect(() => {
    const input = inputRef.current;
    if (!editing || !input) return;
    // Only on entering edit mode: the controlled input already holds the draft, so read it from there
    // rather than making every keystroke a dependency that would refocus and move the caret.
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, [editing]);

  function cancelEditing() {
    setEditing(false);
    setDraft(name);
    setError(null);
  }

  async function rename(source: 'enter' | 'blur') {
    if (!editing || saving.current) return;
    if (trimmed === name) return cancelEditing();
    if (!trimmed || trimmed.length > 4096) {
      if (source === 'blur') return cancelEditing();
      setError('Enter a space name up to 4096 characters.');
      return;
    }
    setEditing(false);
    await perform('rename:' + trimmed, id => onRename(trimmed, id));
  }

  function confirmDeletion() {
    if (saving.current) return;
    if (confirmationName !== name) {
      setConfirmationRejected(true);
      const field = confirmationRef.current;
      if (field) {
        field.focus();
        if (field.classList.contains('input__field--shake')) {
          field.classList.remove('input__field--shake');
          field.getBoundingClientRect();
        }
        field.classList.add('input__field--shake');
      }
      return;
    }
    setConfirmationRejected(false);
    void perform('delete:' + confirmationName, id => onDelete(confirmationName, id));
  }

  async function perform(value: string, action: (id: string) => Promise<string | void>) {
    if (saving.current) return;
    saving.current = true;
    setIsSaving(true);
    setError(null);
    try {
      if (operation.current?.value !== value)
        operation.current = { value, id: crypto.randomUUID() };
      const result = await action(operation.current.id);
      if (result) setError(result);
      else {
        operation.current = undefined;
        setConfirmingDeletion(false);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Couldn’t save the change. Try again.');
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }
  const avatarRef = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const attempt = useRef<{ input: string; operationId: string }>();
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function changeAvatar(next: AvatarPreview | null) {
    if (saving.current) return;
    saving.current = true;
    setIsSaving(true);
    setAvatarPickerOpen(false);
    setAvatarError(null);
    try {
      const input = await avatarInput(next);
      const request = JSON.stringify(input);
      if (attempt.current?.input !== request)
        attempt.current = { input: request, operationId: crypto.randomUUID() };
      const error = await onChangeAvatar(attempt.current.operationId, input);
      if (error) setAvatarError(error);
      else attempt.current = undefined;
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : 'Couldn’t save the avatar. Try again.');
    } finally {
      if (next?.type === 'image' && next.file) URL.revokeObjectURL(next.src);
      saving.current = false;
      setIsSaving(false);
    }
  }

  return (
    <>
    <SettingsSection>
      <button
        ref={avatarRef}
        type="button"
        className="space-page__avatar space-page__avatar--editable icon-picker-trigger"
        aria-label="Change avatar"
        aria-haspopup="dialog"
        aria-expanded={avatarPickerOpen}
        aria-disabled={isSaving || undefined}
        onClick={() => { if (!saving.current) setAvatarPickerOpen(true); }}
      >
        <span className="icon-picker-trigger__visual" aria-hidden="true">{avatar}</span>
      </button>
      <IconPicker
        removeLabel="Remove avatar"
        anchorRef={avatarRef}
        open={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        hasIcon={hasAvatar}
        onSelect={(emoji) => void changeAvatar({ type: 'emoji', emoji })}
        onSelectImage={(image, file) => void changeAvatar({ type: 'image', src: image.src, file })}
        onRemove={() => void changeAvatar(null)}
      />
      {avatarError && <InlineMessage>{avatarError}</InlineMessage>}
      <SettingsGroup>
        <SettingsEntry
          description="Space name"
          labelFor={nameId}
          trailing={!editing && !isSaving && (
            <Button isIconOnly variant="ghost" aria-label="Edit space name"
              onClick={() => { setDraft(name); setError(null); setEditing(true); }}>
              <AppIcon icon="edit" />
            </Button>
          )}
          footer={
            <Input
              id={nameId}
              className="space-page__input"
              hasBackground={false}
              hasBorder={false}
              ref={inputRef}
              value={editing ? draft : name}
              readOnly={!editing}
              disabled={isSaving}
              aria-invalid={editing && (!trimmed || trimmed.length > 4096)}
              onChange={(event) => { setDraft(event.target.value); setError(null); }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void rename('enter');
                } else if (event.key === 'Escape' && editing) {
                  event.stopPropagation();
                  cancelEditing();
                }
              }}
              onBlur={() => void rename('blur')}
            />
          }
        />
        <SettingsEntry
          description="Space ID"
          footer={
              <div className="space-page__id-row">
                <span className="space-page__id" title={spaceId}>{spaceId}</span>
                <Button isIconOnly variant="ghost" size="small" aria-label="Copy space ID"
                  title="Copy space ID"
                  onClick={() => void copySpaceId()}>
                  <AppIcon icon="copy" />
                </Button>
              </div>
          }
        />
      </SettingsGroup>
    </SettingsSection>
    {error && <InlineMessage>{error}</InlineMessage>}
    <SettingsGroup className="settings-group--bare">
      <SettingsEntry
        title="Delete space"
        description="Permanently delete this space, including all notes and files."
        footer={
          <Button variant="outline-danger" size="large" disabled={isSaving}
            onClick={() => { setError(null); setConfirmationName(''); setConfirmationRejected(false); setConfirmingDeletion(true); }}>
            Delete space
          </Button>
        }
      />
    </SettingsGroup>
    <Dialog aria-label="Delete space?" open={confirmingDeletion}
      onClose={() => { if (!saving.current) setConfirmingDeletion(false); }} size="medium">
      <Confirmation
        title="Delete space?"
        description="Permanently delete this space, including all notes and files. This cannot be undone. Please type the space name to confirm."
        confirmLabel={isSaving ? 'Deleting…' : 'Delete space'}
        confirmDisabled={isSaving}
        defaultAction="none"
        onConfirm={confirmDeletion}
        onCancel={() => { if (!saving.current) setConfirmingDeletion(false); }}
      >
        <form className="space-page__delete-form" onSubmit={(event) => {
          event.preventDefault();
          confirmDeletion();
        }}>
          <Input aria-label="Space name" ref={confirmationRef} value={confirmationName}
            placeholder={name} disabled={isSaving}
            autoComplete="off" autoCorrect="off" spellCheck={false}
            aria-invalid={confirmationRejected || undefined}
            onAnimationEnd={(event) => event.currentTarget.classList.remove('input__field--shake')}
            onChange={(event) => {
              setConfirmationName(event.target.value);
              setConfirmationRejected(false);
            }} />
        </form>
        {error && <InlineMessage>{error}</InlineMessage>}
      </Confirmation>
    </Dialog>
    </>
  );
}
