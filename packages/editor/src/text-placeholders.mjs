import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

// View-only hints for the retained editor. Nothing enters document content,
// attributes, clipboard serialization or history when a hint appears/disappears.
export function textPlaceholders({ hideTitle, inlineTitle = false } = {}) {
  return new Plugin({
    props: {
      decorations(state) {
        const decorations = [];
        const title = state.doc.firstChild;
        if (!hideTitle?.() && !title.content.size)
          decorations.push(Decoration.node(0, title.nodeSize, {
            'data-placeholder': inlineTitle ? 'Task title' : 'New note',
          }));
        // Inline task bodies are hidden, even when they contain empty headings.
        if (!inlineTitle)
          state.doc.forEach((node, pos, index) => {
            if (index && node.type.name === 'heading' && !node.content.size)
              decorations.push(Decoration.node(pos, pos + node.nodeSize, {
                'data-placeholder': 'Heading ' + node.attrs.level,
              }));
          });
        return DecorationSet.create(state.doc, decorations);
      },
    },
  });
}
