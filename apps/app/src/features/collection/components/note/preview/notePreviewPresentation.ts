/** Shared viewport inputs, independent of either rendering implementation. */
export interface NotePreviewPresentation {
  coverUrl?: string | null;
  coverPositionAbove?: number;
  className?: string;
  inset?: string;
}
