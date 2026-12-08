import { Button } from '@components/button/Button';

/** Common compact link action. The Toast supplies its own guarded dismiss callback. */
export function toastLinkAction(label: string, onAction: () => void) {
  return (dismiss: () => void) => (
    <Button size="small" isLink onClick={() => {
      onAction();
      dismiss();
    }}>
      {label}
    </Button>
  );
}
