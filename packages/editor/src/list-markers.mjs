import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { blockRows } from './block-structure.mjs';

// One view-only numbering projection for editable and read-only bodies. The
// labels never become saved content or control the fixed marker-column width.
export function listMarkerPresentation() {
  return new Plugin({
    props: { decorations: (state) => listMarkers(state.doc) },
  });
}

function listMarkers(doc) {
  const counters = new Map(), rows = [];
  for (const { node, pos } of blockRows(doc)) {
    const { indent, parentId, listStyle } = node.attrs;
    if (node.type.name !== 'list_item') {
      for (const [id, group] of counters)
        if (group.indent >= indent) counters.delete(id);
      continue;
    }
    const key = JSON.stringify([indent, parentId]);
    let group = counters.get(key);
    if (listStyle !== 'ordered' || !group?.count) {
      group = { indent, count: 0 };
      counters.set(key, group);
    }
    const value = listStyle === 'ordered' ? ++group.count : 0;
    const marker = listStyle === 'ordered' ? value + '.' : '•';
    rows.push({ node, pos, marker });
  }
  return DecorationSet.create(doc, rows.map(({ node, pos, marker }) =>
    Decoration.node(pos, pos + node.nodeSize, {
      'data-marker': marker,
      style: '--list-marker: ' + JSON.stringify(marker),
    })
  ));
}
