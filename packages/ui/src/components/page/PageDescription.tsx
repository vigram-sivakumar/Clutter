import React, { forwardRef, type ReactNode } from 'react';
import type { EditableTextHandle } from '../editable-text/EditableText.types';
import { EditableText } from '../editable-text/EditableText';

interface PageDescriptionProps {
  children: ReactNode;
  editable?: boolean;
  isDisabled?: boolean;
  onFocus?(): void;
  className?: string;
  placeholder?: string;
  /** Optional autofocus for a newly revealed field. */
  autoFocus?: boolean;
  /** Changed text on Enter or blur; persistence belongs to the caller. */
  onCommit?(value: string): void;
  /** Live draft text, including unsaved keystrokes. */
  onEdit?(value: string): void;
  /** Flush pending input on non-escaped blur. */
  onFlush?(): void;
  /** Cancel input not yet admitted for persistence. */
  onCancel?(): void;
  /** ArrowUp/ArrowDown pressed at this field's first/last line — see EditableTextProps.onNavigate. */
  onNavigate?(direction: 'up' | 'down', clientX: number): boolean;
}

/**
 * Markdown main's description rendering primitive. The shared EditableText
 * owns the editing interaction; the caller owns the current metadata.
 */
export const PageDescription = forwardRef<EditableTextHandle, PageDescriptionProps>(function PageDescription(
  {
  children,
  editable,
  isDisabled,
  onFocus,
  className,
  placeholder = 'Add a description…',
  autoFocus,
  onCommit,
  onEdit,
  onFlush,
  onCancel,
  onNavigate,
},
  ref
) {
  return (
    <div className={['page-description', className].filter(Boolean).join(' ')}>
      {editable && typeof children === 'string' ? (
        <EditableText
          value={children}
          ariaLabel="Description"
          isDisabled={isDisabled}
          onFocus={onFocus}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onCommit={onCommit ?? (() => {})}
          onEdit={onEdit}
          onFlush={onFlush}
          onCancel={onCancel}
          onNavigate={onNavigate}
          ref={ref}
        />
      ) : (
        children
      )}
    </div>
  );
});
