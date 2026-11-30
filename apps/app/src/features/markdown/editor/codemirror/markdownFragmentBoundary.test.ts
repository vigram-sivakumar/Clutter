import { describe, expect, it } from 'vitest';
import { TreeFragment, type Tree } from '@lezer/common';
import { parser, GFM } from '@lezer/markdown';

const markdown = parser.configure(GFM);

function snapshot(tree: Tree) {
  const nodes: Array<[string, number, number]> = [];
  tree.iterate({ enter(node) { nodes.push([node.name, node.from, node.to]); } });
  return nodes;
}

const prose = 'This is line one\nThis is line two';
const suffixes = [
  '', '\n\nAnother paragraph', '\n\n# Heading',
  '\n\n- Item one\n- Item two', '\n\n- [ ] Task',
  '\n\n> Quotation', '\n\n```\ncode\n```',
  '\n\n---', '\n\n| A | B |\n|---|---|\n| C | D |',
];

describe('upstream Markdown incremental structural boundary contract', () => {
  it.each(suffixes)('matches fresh parsing after repeated indentation edits: %j', suffix => {
    const source = prose + suffix;
    let tree = markdown.parse(source);
    let fragments = TreeFragment.addTree(tree);
    for (let i = 0; i < 3; i++) {
      for (const indent of [true, false]) {
        const next = indent ? '    ' + source : source;
        fragments = TreeFragment.applyChanges(fragments, [{
          fromA: 0, toA: indent ? 0 : 4,
          fromB: 0, toB: indent ? 4 : 0,
        }]);
        tree = markdown.parse(next, fragments);
        expect(snapshot(tree)).toEqual(snapshot(markdown.parse(next)));
        fragments = TreeFragment.addTree(tree, fragments);
      }
    }
  });
});
