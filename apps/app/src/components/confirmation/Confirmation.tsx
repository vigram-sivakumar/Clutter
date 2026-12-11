import type { ReactNode } from 'react';

import { Button } from '../button/Button';
import { RoundIconButton } from '../button/RoundIconButton';

import './Confirmation.css';

export interface ConfirmationProps {
  title: string;
  description?: string;

  confirmLabel: string;
  cancelLabel?: string;
  /** The confirm button's treatment: 'danger' (default) or the standard 'primary' button. */
  confirmVariant?: 'danger' | 'primary';
  confirmDisabled?: boolean;
  /** Deliberate confirmations default to confirm; exceptional warnings can choose a safe action or none. */
  defaultAction?: 'confirm' | 'cancel' | 'none';

  onConfirm: () => void;
  onCancel: () => void;

  /**
   * A second action in place of Cancel: when given, the footer is [alternate][confirm] with no
   * Cancel button, and a close (×) button in the corner dismisses the confirmation via
   * `onCancel` — the usual "two real choices, dismiss to do neither" shape.
   */
  alternateLabel?: string;
  alternateVariant?: 'danger' | 'primary';
  onAlternate?: () => void;

  /** An optional slot below the description, above the actions (a list, an entry, a preview). Absent: nothing renders. */
  children?: ReactNode;
}

export function Confirmation({
  title,
  description,
  confirmLabel = 'Delete',
  confirmDisabled = false,
  defaultAction = 'confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
  alternateLabel,
  alternateVariant = 'danger',
  onAlternate,
  children,
}: ConfirmationProps) {
  const hasAlternate = onAlternate !== undefined && alternateLabel !== undefined;

  return (
    <div
      data-overlay-no-default={defaultAction === 'none' ? '' : undefined}
      className={['confirmation', hasAlternate && 'confirmation--has-dismiss']
        .filter(Boolean)
        .join(' ')}
    >
      {hasAlternate && (
        <RoundIconButton
          className="confirmation__dismiss"
          icon="dismiss"
          aria-label="Close"
          onClick={onCancel}
        />
      )}
      <div className="confirmation__content">
        <div className="confirmation__header">{title}</div>

        {description && <div className="confirmation__body">{description}</div>}
        {children}
      </div>
      <div className="confirmation__actions">
        {hasAlternate ? (
          <Button
            variant={alternateVariant === 'danger' ? 'danger' : 'primary'}
            size={'large'}
            onClick={onAlternate}
          >
            {alternateLabel}
          </Button>
        ) : (
          <Button data-overlay-default-action={defaultAction === 'cancel' ? '' : undefined} variant={'outline'} size={'large'} onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}

        <Button
          data-overlay-default-action={defaultAction === 'confirm' ? '' : undefined}
          variant={confirmVariant === 'danger' ? 'danger' : 'primary'}
          size={'large'}
          onClick={onConfirm}
          disabled={confirmDisabled}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
