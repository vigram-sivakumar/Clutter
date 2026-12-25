import type { InputHTMLAttributes } from 'react';


export interface SearchProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size'
> {
  onClear?: () => void;
  /** The clear control: the small ghost button (default), or the round dismiss button an overlay uses to close. */
  clearButton?: 'default' | 'round';
  /** Passed straight to `Input`: both default to true. */
  hasBackground?: boolean;
  hasBorder?: boolean;
  size?: 'default' | 'large';
}
