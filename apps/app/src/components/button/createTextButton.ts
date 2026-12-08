import { buttonClassName, type ButtonVariant, type ButtonSize } from './buttonClassName';

/** Native DOM counterpart of the shared Button's text-only form. No React root
 * or widget-specific button styling is needed inside a CodeMirror decoration. */
export function createTextButton(text: string, options: { variant: ButtonVariant; size: ButtonSize; className?: string }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = buttonClassName({ ...options, hasNoIcon: true });
  const label = document.createElement('span');
  label.className = 'button__content';
  label.textContent = text;
  button.append(label);
  return { button, label };
}
