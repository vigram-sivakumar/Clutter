import React, { forwardRef } from 'react';
import type { ComponentProps } from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Button } from './Button.jsx';

type ButtonProps = ComponentProps<typeof Button>;
type SystemIcon = NonNullable<ComponentProps<typeof AppIcon>['icon']>;

type RoundIconButtonProps = Omit<
  ButtonProps,
  'children' | 'isIconOnly' | 'leading' | 'trailing' | 'interaction' | 'size' | 'aria-label'
> & {
  icon: SystemIcon;
  /** `xs` (20px) by default. */
  size?: ButtonProps['size'];
  /** White image control, or primary/secondary foreground fill with an inverse glyph. */
  appearance?: 'default' | 'white' | 'foreground' | 'foreground-secondary';
  /** An icon alone has no text, so its name is required. */
  'aria-label': string;
};

/**
 * The circular icon-only control: `Button` with `variant="filled"` and a round shape. Always icon-only
 * (it takes an `icon`, never children), always named, and `xs` (20px) unless a caller asks for another size.
 * `interaction` is not offered: the subtle interaction hides the fill on hover, which is the opposite of what
 * this button is for.
 */
export const RoundIconButton = forwardRef<HTMLButtonElement, RoundIconButtonProps>(
  function RoundIconButton({ icon, className, size = 'xs', appearance = 'default', ...props }, ref) {
    return (
      <Button
        ref={ref}
        variant="filled"
        size={size}
        isIconOnly
        className={['round-icon-button', appearance !== 'default' && `round-icon-button--${appearance}`, className]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        <AppIcon icon={icon} />
      </Button>
    );
  }
);
