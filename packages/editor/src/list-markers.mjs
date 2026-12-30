import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { blockRows } from './block-structure.mjs';

// One view-only numbering projection for editable and read-only bodies. The
// shared reference reserves intrinsic column width; it is never saved content.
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
    group.reference = marker;
    rows.push({ node, pos, marker, group });
  }
  return DecorationSet.create(doc, rows.map(({ node, pos, marker, group }) =>
    Decoration.node(pos, pos + node.nodeSize, {
      'data-marker': marker,
      // Equal digit advances let the final (largest) label size every member
      // of this run through native CSS, without font measurements or counters.
      style: '--list-marker: ' + JSON.stringify(marker) +
        (node.attrs.listStyle === 'ordered'
          ? ';--list-marker-reference: ' + JSON.stringify(group.reference)
          : ''),
    })
  ));
}
