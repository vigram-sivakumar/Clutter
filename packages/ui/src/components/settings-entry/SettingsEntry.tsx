import React from 'react';
import type { HTMLAttributes, MouseEvent, ReactNode } from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import { InlineMessage } from '../inline-message/InlineMessage.jsx';
import { ownsActivationTarget } from '../../interaction/buildActivationProps';

export interface SettingsEntryProps extends HTMLAttributes<HTMLDivElement> {
  /** `ghost` drops the card background and border; the padding stays. Default: the card surface. */
  variant?: 'default' | 'ghost';
  title?: string;
  description?: string;
  /** Extra classes for the title text, e.g. the global `truncate` utility to cut it to one line. */
  titleClassName?: string;
  /** Extra classes for the description text, e.g. the global `truncate` utility. */
  descriptionClassName?: string;
  /**
   * The `id` of the control this entry labels (usually the input in `footer`): the title renders as a
   * `<label htmlFor>` — or the description when there is no title — so assistive tech names the control and a
   * click on the text focuses it.
   */
  labelFor?: string;
  /** Shown inline right after the description text (e.g. a status badge beside "Location"). Absent: the markup is unchanged. */
  descriptionAdornment?: ReactNode;
  /** Optional visual or control before the title/description column. */
  leading?: ReactNode;
  trailing?: ReactNode;
  footer?: ReactNode;
  /**
   * Why the value entered in this entry is refused, shown under the card, outside it. Present, the card and the message
   * are wrapped together; absent, the markup is unchanged.
   */
  error?: string;
  /**
   * Makes the whole entry clickable (mouse only: no role, tabIndex or key handling). A click that lands on
   * a nested control — a link in the text, a control in the footer or trailing slot — belongs to that
   * control and never fires this.
   */
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
}

function joinClasses(...classes: (string | undefined | false)[]) {
  return classes.filter(Boolean).join(' ');
}

/** A `<label>` when it names a control (`htmlFor`), otherwise a plain `<span>`. */
function TextElement({
  htmlFor,
  className,
  children,
}: {
  htmlFor?: string;
  className: string;
  children: ReactNode;
}) {
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  ) : (
    <span className={className}>{children}</span>
  );
}

export function SettingsEntry({
  variant = 'default',
  title,
  description,
  titleClassName,
  descriptionClassName,
  labelFor,
  descriptionAdornment,
  leading,
  trailing,
  footer,
  error,
  onClick,
  className,
  ...props
}: SettingsEntryProps) {
  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !ownsActivationTarget(event.currentTarget, event.target)) return;
    onClick?.(event);
  }

  const descriptionText = description && (
    <TextElement
      htmlFor={title ? undefined : labelFor}
      className={joinClasses('settings-entry__description', descriptionClassName)}
    >
      {description}
    </TextElement>
  );

  const card = (
    <div
      {...props}
      className={[
        'settings-entry',
        variant === 'ghost' && 'settings-entry--ghost',
        className,
        onClick && 'settings-entry-interactive',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick ? handleClick : undefined}
    >
      {leading && <div className="settings-entry__leading">{leading}</div>}
      <div className="settings-entry__main">
        {(title || description) && (
          <div className="settings-entry__content">
            {title && (
              <TextElement
                htmlFor={labelFor}
                className={joinClasses('settings-entry__title', titleClassName)}
              >
                {title}
              </TextElement>
            )}
            {description && descriptionAdornment ? (
              <div className="settings-entry__description-row">
                {descriptionText}
                {descriptionAdornment}
              </div>
            ) : (
              description && descriptionText
            )}
          </div>
        )}
        {footer && <div className="settings-entry__footer">{footer}</div>}
      </div>
      {trailing && <div className="settings-entry__trailing">{trailing}</div>}
    </div>
  );

  if (!error) return card;
  return (
    <div className="settings-entry-field">
      {card}
      <InlineMessage className="settings-entry__error">
        <AppIcon icon="exclamation" size={16} slotSize={16} />
        {error}
      </InlineMessage>
    </div>
  );
}
