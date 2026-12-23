import React from 'react';

/**
 * A raised group of buttons that read as one control. Children are `Button`s (or anything with the `button` class);
 * `ButtonGroupDivider` between two of them draws a thin separator. The group sets only the container (raised
 * surface, radius, padding, gap): size comes from the child buttons, and what the buttons do stays with the caller.
 */
export function ButtonGroup({ children, className, ...props }) {
  return <div {...props} role={props.role ?? 'group'} className={['button-group--raised', className].filter(Boolean).join(' ')}>{children}</div>;
}

/** A thin vertical rule between two buttons of a group. Decorative. */
export function ButtonGroupDivider() {
  return <span className="button-group__divider" aria-hidden="true" />;
}
