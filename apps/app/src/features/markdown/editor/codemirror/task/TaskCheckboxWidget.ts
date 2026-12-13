import { createEditorWidgetButton } from '../editorFocus';
import { WidgetType, type EditorView } from '@codemirror/view';
import { setTaskMarkerSeparatorMetric } from '../list/listMarkerWidth';
import { TASK_OVERDUE_CLASS } from './taskOverduePresentation';

/**
 * The at-rest rendered form of a `TaskMarker` — the visual checkbox
 * matching the project's `Checkbox` component (`apps/app/src/components/checkbox/Checkbox.tsx`),
 * standing in for the raw `[ ]`/`[x]`/`[X]` source. Same shape as
 * `TagWidget`/`WikiLinkWidget`'s own at-rest widgets. `checked` is read
 * directly off the real `TaskMarker` text by the decoration that constructs
 * this widget (`isTaskMarkerChecked`, `taskEngagement.ts`) — this class
 * carries no state of its own and never diverges from the document.
 *
 * Unlike Tag/Date/WikiLink, there is no "engaged" (revealed-raw-text)
 * state for this construct at all — the checkbox always renders, regardless
 * of caret position (explicit product decision, task visual-rendering slice:
 * "do not invent a reveal Markdown mode"). So this widget is the *only*
 * rendered form `taskCheckboxDecoration.ts` ever produces for a `TaskMarker`,
 * not one branch of a reveal/conceal pair.
 *
 * **SVG Reuse**: Since CodeMirror widgets must create DOM directly (not React),
 * the SVG and CSS design tokens are reused from the project's `Checkbox`
 * component to ensure the visual checkbox in the Markdown editor looks and
 * behaves exactly like the rest of the application's checkboxes:
 * - SVG icons: `checkbox-checked.svg` and `checkbox-unchecked.svg`
 * - CSS styling: same variables and layout as `Checkbox.css`
 * - Dimensions and theme variables: `--height-xs`, `--accent`, etc.
 *
 * `role="checkbox"`/`aria-checked` (not `role="button"`, unlike `TagWidget`)
 * — this construct's own accessibility semantics are a real binary toggle
 * state, not a filter/open action.
 */
export class TaskCheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly overdue = false) {
    super();
  }

  override eq(other: TaskCheckboxWidget): boolean {
    return this.checked === other.checked && this.overdue === other.overdue;
  }

  override toDOM(view: EditorView): HTMLElement {
    const button = createEditorWidgetButton();
    button.setAttribute('role', 'checkbox');
    button.setAttribute('aria-checked', String(this.checked));
    button.classList.add('cm-list-marker', 'cm-task-checkbox');
    if (!this.checked && this.overdue) button.classList.add(TASK_OVERDUE_CLASS);
    setTaskMarkerSeparatorMetric(view, button);

    if (this.checked) {
      // Filled rounded square and tick; match checkbox-checked.svg.
      button.innerHTML = '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="16" height="16" rx="6" fill="currentColor"/><path d="M5 8.42857L6.8 11L11 5" stroke="var(--foreground-on-brand, #FFF)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    } else {
      // Inset stroke gives the same 16px outer bounds and 6px outer radius.
      // Match checkbox-unchecked.svg; no per-instance SVG mask IDs.
      button.innerHTML = '<svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="0.6" y="0.6" width="14.8" height="14.8" rx="5.4" stroke="currentColor" stroke-width="1.2"/></svg>';
    }

    return button;
  }

  /**
   * Same fix `TagWidget.ignoreEvent`/`WikiLinkWidget.ignoreEvent` document
   * on themselves: a `WidgetType`'s default is to ignore every event,
   * which would silently discard `mousedown` before
   * `tokenMouseHandlers.ts`'s `EditorView.domEventHandlers` listener ever
   * saw it. Only `mousedown` needs to pass through — that's the only
   * event type the checkbox's own click-to-toggle mechanism
   * (`taskCheckboxMouseHandlers.ts`) listens for.
   */
  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown';
  }
}
