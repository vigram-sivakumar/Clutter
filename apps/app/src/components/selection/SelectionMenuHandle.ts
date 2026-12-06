/** A selection context menu handles a row's identity and pointer position; false leaves the ordinary row menu alone. */
export interface SelectionMenuHandle {
  handle(id: string, point: { readonly x: number; readonly y: number }): boolean;
}
