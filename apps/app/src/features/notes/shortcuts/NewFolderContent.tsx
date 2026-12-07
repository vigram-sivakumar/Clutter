import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AppIcon } from '@shared/icon';
import { AppThumbnail } from '@shared/thumbnail';
import { parseWebUrl } from '@shared/helpers/parseWebUrl';
import { Input } from '@components/input/Input';
import { Button } from '@components/button/Button';
import { RoundIconButton } from '@components/button/RoundIconButton';
import { IconPicker } from '@components/icon-picker/IconPicker';
import { useRejectShake } from '@components/property-list/useRejectShake';
import { useOverlay } from '@components/overlay/hooks/useOverlay';
import { getFolderTitlePlaceholder } from '@core/presentation/PageDisplayPlaceholders';

import './NewFolderContent.css';

/**
 * The wording of this one name + description dialog. The New folder modal is the default; a variant
 * ("Create template") supplies its own words and reuses everything else — field layout, duplicate
 * validation, the submit lifecycle, styling.
 */
export interface NewFolderContentLabels {
  readonly title: string;
  readonly nameLabel: string;
  readonly namePlaceholder: string;
  /** The error under the name field for a duplicate name. */
  readonly duplicateMessage: (name: string) => string;
  readonly submitLabel: string;
  readonly failureMessage: string;
}

export const NEW_FOLDER_LABELS: NewFolderContentLabels = {
  title: 'New folder',
  nameLabel: 'Folder name',
  namePlaceholder: getFolderTitlePlaceholder(),
  duplicateMessage: () => 'Folder name already exists',
  submitLabel: 'Create',
  failureMessage: 'Failed to create folder',
};

/** The wording of the same dialog in rename mode: "Rename folder" with Save, for whatever is being renamed. */
export function renameLabels(noun: 'folder' | 'note' | 'file'): NewFolderContentLabels {
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);

  return {
    title: `Rename ${noun}`,
    nameLabel: `${Noun} name`,
    namePlaceholder: noun === 'folder' ? getFolderTitlePlaceholder() : `${Noun} name`,
    duplicateMessage: () => `${Noun} name already exists`,
    submitLabel: 'Save',
    failureMessage: `Failed to rename ${noun}`,
  };
}

/** The source is a staged native file path or web URL, never persisted metadata. */
export type IconImageEdit =
  | { readonly kind: 'upload'; readonly path: string }
  | { readonly kind: 'clear' };

export interface NewFolderContentProps {
  onClose(): void;
  /** Wording; absent = the New folder modal's own. */
  labels?: NewFolderContentLabels;
  /** Prefilled values — the user edits them before submitting. */
  initialName?: string;
  initialDescription?: string;
  /** The existing resource identity (rename mode). */
  initialIcon?: string;
  initialIconImage?: string;
  /** Only resource creation/rename hosts that support image submission opt in. */
  allowImageUpload?: boolean;
  /** Whether the dialog has a Description field. Default true; a file has none. */
  withDescription?: boolean;
  /** Whether the footer offers the icon picker (a folder has an icon here; a template does not). Default true. */
  withIcon?: boolean;
  /** Shows a Cancel button beside the submit button. Default false (the header's close button is the folder modal's only dismiss). */
  withCancel?: boolean;
  /**
   * The same synchronous sibling-name pre-check the Notes sidebar's inline
   * "New Folder" row uses (FolderOperations.canCreate) — a plain callback,
   * never a FolderOperations import here (ARCHITECTURE_RULES rule 6).
   */
  canCreate(name: string): boolean;
  /** Submits the staged values; imageEdit is absent when the existing image is unchanged. */
  onSubmit(name: string, icon: string | undefined, description: string | undefined, imageEdit?: IconImageEdit): Promise<void>;
}

/**
 * The New folder modal's content. UI state only: the draft name and the
 * submit request's lifecycle. It unmounts whenever its Dialog closes, so
 * every open starts fresh.
 */
export function NewFolderContent({
  onClose,
  canCreate,
  onSubmit,
  labels = NEW_FOLDER_LABELS,
  initialName = '',
  initialDescription = '',
  initialIcon,
  initialIconImage,
  allowImageUpload = false,
  withDescription = true,
  withIcon = true,
  withCancel = false,
}: NewFolderContentProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [icon, setIcon] = useState<string | undefined>(initialIcon);
  const [imageEdit, setImageEdit] = useState<IconImageEdit>();
  const iconPicker = useOverlay<HTMLButtonElement>();
  const existingImage = imageEdit === undefined ? initialIconImage : undefined;
  const pendingImage = imageEdit?.kind === 'upload';
  const pendingUrl = imageEdit?.kind === 'upload' ? parseWebUrl(imageEdit.path)?.href : undefined;
  const hasIcon = Boolean(icon || existingImage || pendingImage);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // The name field's reject shake (EditableText's, via useRejectShake), played when Create is
  // pressed with an invalid name: empty, a duplicate, or one the save refuses. Input puts its className on its wrapper, so the class goes on the native
  // field itself through the ref.
  const nameFieldRef = useRef<HTMLInputElement>(null);
  const { shakeClassName, shake } = useRejectShake();
  useEffect(() => {
    const field = nameFieldRef.current;
    if (!field || !shakeClassName) return;
    field.classList.add(shakeClassName);
    return () => field.classList.remove(shakeClassName);
  }, [shakeClassName]);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const trimmed = name.trim();
  const isDuplicate = trimmed !== '' && !canCreate(trimmed);
  const canSubmit = trimmed !== '' && !isDuplicate && !isSubmitting;

  // The error appears as the name becomes a duplicate: the field shakes with it, like any rejected input.
  useEffect(() => {
    if (isDuplicate) {
      shake();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shake` is recreated each render; only the appearance matters
  }, [isDuplicate]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (trimmed === '' || isDuplicate) {
      shake();
      nameFieldRef.current?.focus();
      return;
    }

    if (!canSubmit) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(undefined);

    try {
      const nextDescription = withDescription && description.trim() !== '' ? description.trim() : undefined;
      if (imageEdit && allowImageUpload && withIcon) {
        await onSubmit(trimmed, icon, nextDescription, imageEdit);
      } else {
        await onSubmit(trimmed, icon, nextDescription);
      }
      onClose();
    } catch (error) {
      setIsSubmitting(false);
      shake();
      nameFieldRef.current?.focus();
      setSubmitError(error instanceof Error ? error.message : labels.failureMessage);
    }
  };

  return (
    <form className="new-folder" onSubmit={handleSubmit} noValidate>
      <div className="new-folder__header">
        <span className="new-folder__title">{labels.title}</span>
        <RoundIconButton
          type="button"
          icon="dismiss"
          aria-label="Close"
          onClick={onClose}
        />
      </div>

      <div className="new-folder__field">
        <Input
          ref={nameFieldRef}
          value={name}
          placeholder={labels.namePlaceholder}
          aria-label={labels.nameLabel}
          autoFocus
          aria-invalid={isDuplicate}
          onChange={(event) => setName(event.target.value)}
        />
        {isDuplicate && (
          <span className="new-folder__error" role="alert">
            {labels.duplicateMessage(trimmed)}
          </span>
        )}
      </div>

      {withDescription && (
        <Input
          multiline
          value={description}
          placeholder="Description"
          aria-label="Description"
          onChange={(event) => setDescription(event.target.value)}
        />
      )}

      {submitError && (
        <span className="new-folder__error" role="alert">
          {submitError}
        </span>
      )}

      <div className="new-folder__footer">
        {withIcon && (
          <Button
            ref={iconPicker.anchorRef}
            type="button"
            className="new-folder__emoji-button"
            variant="ghost"
            size="medium"
            interaction="subtle"
            leading={pendingUrl
              ? <AppThumbnail src={pendingUrl} border={false} fallback={<AppIcon icon="image" />} showFallbackWhileLoading />
              : pendingImage || existingImage
              ? <AppIcon icon="image" emoji={existingImage ? icon : undefined} iconImage={existingImage} />
              : icon ? <span className="new-folder__emoji">{icon}</span> : <AppIcon icon="smile" />}
            aria-label={pendingImage ? 'Image selected. Change icon' : existingImage ? 'Image icon. Change icon' : icon ? `Emoji ${icon}. ${allowImageUpload ? 'Change icon' : 'Change emoji'}` : allowImageUpload ? 'Choose icon' : 'Choose emoji'}
            disabled={isSubmitting}
            onClick={iconPicker.toggle}
          />
        )}
        {!withIcon && <span />}
        <div className="new-folder__actions">
          {withCancel && (
            <Button type="button" variant="ghost" size="medium" interaction="subtle" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            className="new-folder__create-button"
            variant="primary"
            size="medium"
          >
            {labels.submitLabel}
          </Button>
        </div>
      </div>

      {withIcon && (
      <IconPicker
        anchorRef={iconPicker.anchorRef}
        open={iconPicker.open && !isSubmitting}
        onClose={iconPicker.hide}
        hasIcon={hasIcon}
        onSelect={(emoji) => {
          iconPicker.hide();
          setIcon(emoji);
          setImageEdit(initialIconImage ? { kind: 'clear' } : undefined);
        }}
        onUploadImage={allowImageUpload ? (path) => {
          iconPicker.hide();
          setIcon(undefined);
          setImageEdit({ kind: 'upload', path });
        } : undefined}
        onRemove={() => {
          iconPicker.hide();
          setIcon(undefined);
          setImageEdit(initialIconImage ? { kind: 'clear' } : undefined);
        }}
      />
      )}
    </form>
  );
}
