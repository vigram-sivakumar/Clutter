// The note context orders edits across its document and the task title contexts it owns.
export class OrderedHistory {
  constructor() {
    this.undo = [];
    this.redo = [];
    this.last = null;
    this.revision = 0;
    this.pending = false;
  }
  beforeEdit(source) {
    if (this.last !== source) this.last?.manager.stopCapturing();
    this.last = source;
  }
  record(source) {
    for (const previous of new Set(this.redo))
      if (previous !== source) previous.manager?.clear(false, true);
    this.redo.length = 0;
    this.undo.push(source);
    this.revision++;
  }
  recordAction(action) {
    this.last?.manager.stopCapturing();
    this.last = null;
    this.record({ action });
  }
  clear(source) {
    for (const stack of [this.undo, this.redo])
      for (let i = stack.length - 1; i >= 0; i--)
        if (stack[i] === source) stack.splice(i, 1);
    if (this.last === source) this.last = null;
    this.revision++;
  }
  run(direction, view, options) {
    if (this.pending) return false;
    const from = this[direction];
    const to = direction === 'undo' ? this.redo : this.undo;
    this.last?.manager.stopCapturing();
    this.last = null;
    while (from.length) {
      const source = from.at(-1);
      if (source.action) {
        const revision = this.revision;
        this.pending = true;
        source.action(direction, (accepted) => {
          this.pending = false;
          if (!accepted) return;
          const index = from.indexOf(source);
          if (index >= 0) from.splice(index, 1);
          if (this.revision === revision) to.push(source);
        });
        return true;
      }
      const stack = direction === 'undo'
        ? source.manager.undoStack
        : source.manager.redoStack;
      const before = stack.length;
      const changed = source.run(view, direction, options);
      if (!changed && source.blocked?.()) return false;
      // Y can discard obsolete items when a peer already removed their targets.
      let remaining = Math.max(before - stack.length, 1);
      for (let i = from.length - 1; i >= 0 && remaining; i--)
        if (from[i] === source) {
          from.splice(i, 1);
          remaining--;
        }
      if (changed) {
        to.push(source);
        return true;
      }
    }
    return false;
  }
}
