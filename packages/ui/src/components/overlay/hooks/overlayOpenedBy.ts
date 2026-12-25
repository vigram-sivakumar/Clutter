import type { InputModality } from '../../../interaction/inputModality';

// How an overlay was opened decides whether its close restores focus to its trigger. A menu that hands its trigger to a
// picker and takes it back on Escape is still the same opening: the Escape that closed the picker is not how the menu
// was opened, so the menu keeps the modality it was first opened with. Keyed by the trigger, which is the handoff's key.
const openedBy = new WeakMap<Element, InputModality>();
const handedOff = new WeakSet<Element>();
const resuming = new WeakSet<Element>();

/** A picker replaces the menu on this trigger. Its opening does not replace the menu's modality. */
export function beginOverlayHandoff(trigger: Element): void {
  handedOff.add(trigger);
}

/** The picker closed. `resume` means the menu is reopened on the same trigger and keeps its own opening. */
export function endOverlayHandoff(trigger: Element, resume: boolean): void {
  handedOff.delete(trigger);
  if (resume) resuming.add(trigger);
}

/** The modality an overlay counts as its opening, read as it opens. `current` is the input that opened it now. */
export function resolveOpenedBy(trigger: Element | null | undefined, current: InputModality): InputModality {
  if (!trigger) return current;
  if (resuming.delete(trigger)) return openedBy.get(trigger) ?? current;
  if (!handedOff.has(trigger)) openedBy.set(trigger, current);
  return current;
}
