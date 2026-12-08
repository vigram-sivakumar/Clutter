import { Button, type ButtonProps } from '@components/button/Button';
import type { ToastActionSize } from './Toast';

/** Standard compact Toast action: ghost for optional reversal, outline for a routine next step.
 * The Toast supplies the layout's required Button size (small horizontal, medium vertical).
 * For multiple actions use a render callback and forward its size to each shared Button.
 */
export function toastButtonAction(label: string, onAction: () => void, variant: ButtonProps['variant'] = 'outline') {
  return (dismiss: () => void, size: ToastActionSize = 'small') => (
    <Button size={size} variant={variant} onClick={() => {
      onAction();
      dismiss();
    }}>
      {label}
    </Button>
  );
}
