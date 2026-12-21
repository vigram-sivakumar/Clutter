import React, { useEffect, useRef, useState } from 'react';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { AppThumbnail } from '../../../components/icon/AppThumbnail.jsx';
import { Input } from '../../../components/input/Input.jsx';
import { InlineMessage } from '../../../components/inline-message/InlineMessage.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { RoundIconButton } from '../../../components/button/RoundIconButton';
import { IconPicker } from '../../../components/icon-picker/IconPicker.jsx';

const defaultLabels = {
  title: 'New folder', nameLabel: 'Folder name', namePlaceholder: 'New folder', submitLabel: 'Create', failureMessage: 'Failed to create folder',
};
export const editFolderLabels = {
  title: 'Edit folder', nameLabel: 'Folder name', namePlaceholder: 'New folder', submitLabel: 'Save', failureMessage: 'Failed to update folder',
};
const duplicateMessage = 'Folder name already exists';

export function NewFolderContent({ onClose, canCreate, onSubmit, initialName = '', initialDescription = '', initialIcon, folderId, readIcon, labels = defaultLabels, withDescription = true, withIcon = true, withCancel = false, allowEmptyName = false, onBusyChange, onDraftChange }) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [icon, setIcon] = useState(initialIcon);
  const [iconEdited, setIconEdited] = useState(false);
  const [loadedIcon, setLoadedIcon] = useState();
  const hash = icon?.hash;
  useEffect(() => {
    if (!hash || !readIcon || !folderId) return;
    let active = true;
    let url;
    void readIcon(folderId, hash).then(blob => {
      if (!active || !blob) return;
      url = URL.createObjectURL(blob);
      setLoadedIcon({ hash, url });
    }).catch(() => {});
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [folderId, hash, readIcon]);
  const iconSource = icon?.src ?? (loadedIcon?.hash === hash ? loadedIcon?.url : undefined);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState();
  const iconAnchor = useRef(null);
  const nameFieldRef = useRef(null);
  useEffect(() => () => {
    if (icon?.file && icon.src) URL.revokeObjectURL(icon.src);
  }, [icon]);
  const submitting = useRef(false);
  const trimmed = name.trim();
  const isDuplicate = trimmed !== '' && !canCreate(trimmed);

  function shake() {
    const field = nameFieldRef.current;
    if (!field) return;
    field.classList.remove('input__field--shake');
    void field.offsetWidth;
    field.classList.add('input__field--shake');
  }

  useEffect(() => { if (isDuplicate) shake(); }, [isDuplicate]);

  async function handleSubmit(event) {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (submitting.current) return;
    if ((!allowEmptyName && !trimmed) || isDuplicate) {
      shake();
      nameFieldRef.current?.focus();
      return;
    }

    submitting.current = true;
    setIsSubmitting(true);
    onBusyChange?.(true);
    setSubmitError(undefined);
    try {
      await onSubmit(allowEmptyName ? name : trimmed, iconEdited ? icon ?? null : undefined, description.trim() || null);
      onClose();
    } catch (error) {
      shake();
      nameFieldRef.current?.focus();
      setSubmitError(error instanceof Error ? error.message : labels.failureMessage);
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
      onBusyChange?.(false);
    }
  }

  function chooseIcon(value) {
    setIcon(value);
    setIconEdited(true);
    onDraftChange?.(name, value ?? null, description.trim() || null);
    setPickerOpen(false);
  }

  return (
    <form className="new-folder" onSubmit={handleSubmit} noValidate>
      <div className="new-folder__header">
        <span className="new-folder__title">{labels.title}</span>
        <RoundIconButton type="button" icon="dismiss" aria-label="Close" disabled={isSubmitting} onClick={onClose} />
      </div>

      <div className="new-folder__field">
        <Input
          ref={nameFieldRef}
          value={name}
          placeholder={labels.namePlaceholder}
          aria-label={labels.nameLabel}
          autoFocus
          aria-invalid={isDuplicate}
          onChange={(event) => { setName(event.target.value); setSubmitError(undefined); onDraftChange?.(event.target.value, iconEdited ? icon ?? null : undefined, description.trim() || null); }}
          onAnimationEnd={(event) => event.currentTarget.classList.remove('input__field--shake')}
        />
        {isDuplicate && <InlineMessage className="new-folder__error">{duplicateMessage}</InlineMessage>}
      </div>

      {withDescription && <Input multiline value={description} placeholder="Description" aria-label="Description"
        onChange={(event) => { setDescription(event.target.value); onDraftChange?.(name, iconEdited ? icon ?? null : undefined, event.target.value.trim() || null); }} />}

      {!isDuplicate && submitError && <InlineMessage className="new-folder__error">{submitError}</InlineMessage>}

      <div className="new-folder__footer">
        {withIcon ? <Button
          ref={iconAnchor}
          type="button"
          className="new-folder__emoji-button"
          variant="ghost"
          size="medium"
          interaction="subtle"
          leading={icon?.type === 'image'
            ? iconSource ? <AppThumbnail src={iconSource} fallback={<AppIcon icon="image" />} showFallbackWhileLoading /> : <AppIcon icon="image" />
            : icon ? <span className="new-folder__emoji">{icon.emoji}</span> : <AppIcon icon="smile" />}
          aria-label={icon ? 'Change icon' : 'Choose icon'}
          aria-haspopup="dialog"
          aria-expanded={pickerOpen && !isSubmitting}
          disabled={isSubmitting}
          onClick={() => setPickerOpen(open => !open)}
        /> : <span />}
        <div className="new-folder__actions">
          {withCancel && <Button type="button" variant="ghost" size="medium" interaction="subtle" disabled={isSubmitting} onClick={onClose}>Cancel</Button>}
          <Button type="submit" className="new-folder__create-button" variant="primary" size="medium">
            {isSubmitting ? 'Saving…' : labels.submitLabel}
          </Button>
        </div>
      </div>

      {withIcon && <IconPicker
        anchorRef={iconAnchor}
        open={pickerOpen && !isSubmitting}
        onClose={() => setPickerOpen(false)}
        hasIcon={Boolean(icon)}
        onSelect={(emoji) => chooseIcon({ type: 'emoji', emoji })}
        onSelectImage={(image, file) => chooseIcon({ type: 'image', src: image.src, file })}
        onRemove={() => chooseIcon(null)}
      />}
    </form>
  );
}
