/** A selection context menu handles row identity, anchor position and an optional actual keyboard opener. False leaves the ordinary row menu alone. */
export interface SelectionMenuHandle {
  handle(id: string, point: { readonly x: number; readonly y: number }, returnTarget?: HTMLElement): boolean;
}
