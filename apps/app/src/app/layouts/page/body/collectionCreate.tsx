/** The contextual trailing creation row for List and Table, when the collection can create. */
export function createNewItem(onCreate: (() => void) | undefined, label: string) {
  return onCreate ? { label, onClick: onCreate } : undefined;
}
