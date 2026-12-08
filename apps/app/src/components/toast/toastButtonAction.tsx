import { Button, type ButtonProps } from '@components/button/Button';

/** Standard compact Toast action: ghost for optional reversal, outline for a routine next step.
 * For more complex actions use the actions slot directly. Only one action should be strongly emphasized.
 */
export function toastButtonAction(label: string, onAction: () => void, variant: ButtonProps['variant'] = 'outline') {
  return (dismiss: () => void) => (
    <Button size="small" variant={variant} onClick={() => {
      onAction();
      dismiss();
    }}>
      {label}
    </Button>
  );
}
