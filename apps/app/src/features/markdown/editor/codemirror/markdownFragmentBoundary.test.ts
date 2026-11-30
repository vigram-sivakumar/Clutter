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

describe('structural edits at different document boundaries', () => {
  const cases = [
    ['leading indentation', '', '    ', '', 'literal\nsecond\n\n# Tail'],
    ['middle indentation', '# Before\n\n', '    ', '', 'literal\nsecond\n\n# Tail'],
    ['partial outdent', '# Before\n\n', '    ', '   ', 'literal\nsecond\n\n# Tail'],
    ['list marker', '# Before\n\n', '- ', '', 'literal\nsecond\n\n# Tail'],
    ['task marker', '# Before\n\n', '- [ ] ', '', 'literal\nsecond\n\n# Tail'],
    ['heading marker', '# Before\n\n', '# ', '', 'literal\nsecond\n\n# Tail'],
    ['quote marker', '# Before\n\n', '> ', '', 'literal\nsecond\n\n# Tail'],
    ['nested list indentation', '- parent\n', '    - ', '- ', 'child\n\n# Tail'],
    ['quoted indentation', '> first\n>\n> ', '    ', '', 'literal\n> second\n\n# Tail'],
    ['fence replacement', '# Before\n\n', '```\n', '', 'literal\nsecond\n\n# Tail'],
    ['range replacement', '# Before\n\n', '    literal', '> replacement', '\nsecond\n\n# Tail'],
    ['blank boundary', 'first\n', '\n    ', '', 'literal\nsecond\n\n# Tail'],
  ] as const;

  it.each(cases)('%s: reversible replacement matches fresh node ranges', (_label, prefix, a, b, suffix) => {
    let source = prefix + a + suffix;
    let tree = markdown.parse(source);
    let fragments = TreeFragment.addTree(tree);
    for (const [oldText, newText] of [[a, b], [b, a], [a, b], [b, a]] as const) {
      const from = prefix.length;
      expect(source.slice(from, from + oldText.length)).toBe(oldText);
      source = prefix + newText + suffix;
      fragments = TreeFragment.applyChanges(fragments, [{
        fromA: from, toA: from + oldText.length,
        fromB: from, toB: from + newText.length,
      }]);
      tree = markdown.parse(source, fragments);
      expect(snapshot(tree)).toEqual(snapshot(markdown.parse(source)));
      fragments = TreeFragment.addTree(tree, fragments);
    }
  });

  it('retains distant subtree identity in a large document after outdent', () => {
    const tail = Array.from({ length: 1200 }, (_, i) => '# Heading ' + i + '\n\nParagraph ' + i + '\n\n').join('');
    const source = prose + '\n\n' + tail;
    const before = markdown.parse('    ' + source);
    const fragments = TreeFragment.applyChanges(TreeFragment.addTree(before), [
      { fromA: 0, toA: 4, fromB: 0, toB: 0 },
    ]);
    const after = markdown.parse(source, fragments);
    expect(snapshot(after)).toEqual(snapshot(markdown.parse(source)));
    const oldNodes = new Map<number, Tree>();
    before.iterate({ enter(node) {
      if (node.name === 'ATXHeading1' && node.from > 1000 && node.node.tree) {
        oldNodes.set(node.from - 4, node.node.tree);
      }
    } });
    let reused = 0;
    after.iterate({ enter(node) {
      if (node.name === 'ATXHeading1' && oldNodes.has(node.from) && oldNodes.get(node.from) === node.node.tree) reused++;
    } });
    expect(oldNodes.size).toBeGreaterThan(100);
    expect(reused).toBeGreaterThan(oldNodes.size * 0.8);
  });
});
