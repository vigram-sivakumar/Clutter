import React from 'react';

/**
 * A short error message shown beside the control or flow it concerns (a rejected name, a failed upload).
 *
 * Responsibility: danger caption presentation and `role="alert"` semantics, once. It is announced when it
 * appears, so render it only while the error exists (`{error && <InlineMessage>…</InlineMessage>}`). Placement
 * (centring, weight, an icon, margins) stays with the consumer through `className` and `children`.
 *
 * Not for loading, empty or other status text: that is polite, non-error content owned by its container.
 * Not for transient app-level feedback: that is the Toast.
 *
 * @param {React.HTMLAttributes<HTMLSpanElement>} props
 */
export function InlineMessage({ className, children, ...props }) {
  return (
    <span {...props} className={['inline-message', className].filter(Boolean).join(' ')} role="alert">
      {children}
    </span>
  );
}
