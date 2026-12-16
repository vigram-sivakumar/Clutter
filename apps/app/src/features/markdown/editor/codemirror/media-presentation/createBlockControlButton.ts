import { createEditorWidgetButton } from '../editorFocus';
import { buttonClassName } from '@components/button/buttonClassName';
import '@components/button/ButtonGroup.css';

/** Shared widget-owned action group. Surface classes remain behavioural
 * hooks for positioning, menu admission and passive/read-only hiding. */
export function createEmbedControls(
  classNames: readonly string[],
  alwaysVisible = false,
): HTMLDivElement {
  const controls = document.createElement('div');
  controls.classList.add('button-group--raised', 'cm-embed-controls', ...classNames);
  if (alwaysVisible) controls.classList.add('cm-embed-controls--always-visible');
  controls.contentEditable = 'false';
  return controls;
}

interface BlockControlOptions {
  readonly classNames?: readonly string[];
  /** The control opens a menu; the existing menu owner updates expanded state. */
  readonly menu?: boolean;
  /** PDF controls release their own focus after activation so pagination
   * does not leave the hover-reveal header permanently visible. */
  readonly blurAfterActivation?: boolean;
}

/** Shared native floating-control construction for document widgets.
 * Keep native activation and the existing single root-editor Tab stop;
 * a control owns its gesture, not the document selection. The caller
 * retains exact source admission, permissions, geometry and its action. */
export function createBlockControlButton(
  iconHtml: string,
  label: string,
  onActivate: (button: HTMLButtonElement) => void,
  options: BlockControlOptions = {}
): HTMLButtonElement {
  const button = createEditorWidgetButton();
  button.className = buttonClassName({
    variant: 'ghost',
    size: 'small',
    isIconOnly: true,
    className: (options.classNames ?? ['cm-media-control']).join(' '),
  });
  button.setAttribute('aria-label', label);
  if (options.menu) {
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
  }
  button.title = label;
  const content = document.createElement('span');
  content.className = 'button__content';
  content.innerHTML = iconHtml;
  button.append(content);
  button.addEventListener('mousedown', event => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    // Keep disabled pagination controls in pointer hit-testing so the
    // hover-reveal owner receives symmetric events from both arrows.
    if (button.getAttribute('aria-disabled') === 'true') return;
    onActivate(button);
    if (options.blurAfterActivation) button.blur();
  });
  return button;
}
