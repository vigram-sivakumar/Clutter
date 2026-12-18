import React from 'react';

interface SpinnerProps {
  label: string;
}

/** An indeterminate loading indicator; no estimated completion percentage. */
export function Spinner({ label }: SpinnerProps) {
  return (
    <span className="spinner" role="progressbar" aria-label={label}>
      <svg className="spinner__ring" viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none" strokeWidth="2">
        <circle className="spinner__track" cx="10" cy="10" r="9" />
        <path className="spinner__arc" d="M3.636 3.636 A9 9 0 0 1 16.364 3.636" strokeLinecap="round" />
      </svg>
    </span>
  );
}
