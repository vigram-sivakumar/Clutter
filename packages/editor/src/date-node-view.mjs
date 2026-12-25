// PM owns the atomic date's DOM; the host supplies its presentation and calendar-day notifications.
// Keep the real ISO attribute for parsing/serialization and never dispatch a document transaction on rollover.
export function dateNodeView(node, parent, { format, watch }) {
  const dom = parent.dom.ownerDocument.createElement('span');
  dom.contentEditable = 'false';
  let current = node;
  const render = () => {
    const value = current.attrs.value;
    dom.dataset.date = value;
    dom.textContent = format(value) ?? value;
  };
  render();
  const unsubscribe = watch?.(render);
  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false;
      current = next;
      render();
      return true;
    },
    ignoreMutation: () => true,
    destroy() { unsubscribe?.(); },
  };
}
