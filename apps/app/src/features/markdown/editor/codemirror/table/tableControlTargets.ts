/** The table owns these controls even when they are outside real cells.
 * Shared by document-level frame selection and table-level pointer routing:
 * the frame sweep must never claim an interactive table control before its
 * own delegated pointer handler runs. The selection outline is not a control.
 */
export const TABLE_HANDLE_CONTROL_SELECTOR = [
  '.cm-table-row-handle', '.cm-table-column-handle',
  '.cm-table-row-handle-hit', '.cm-table-column-handle-hit',
  '.cm-table-axis-active-handle', '.cm-table-axis-dot',
].join(', ');
export const TABLE_CONTROL_SELECTOR = `button, ${TABLE_HANDLE_CONTROL_SELECTOR}`;
