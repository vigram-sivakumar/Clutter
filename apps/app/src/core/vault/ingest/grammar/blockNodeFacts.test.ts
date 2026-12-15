import { describe, expect, it } from 'vitest';
import { parser } from '@lezer/markdown';
import { markdownGrammarExtensions } from './markdownGrammarExtensions';
import { DIVIDER_NODE_NAMES, isDividerNode, canCarryDividerLabel, dividerLabelForNode } from './dividerLabelMatch';
import { LIST_CONTAINER_NODE_NAMES, isListContainerNode } from './listNodes';

describe('shared block grammar identity', () => {
  it('recognizes exactly the list containers, not their items or markers', () => {
    expect(LIST_CONTAINER_NODE_NAMES).toEqual(['BulletList', 'OrderedList']);
    for (const name of LIST_CONTAINER_NODE_NAMES) expect(isListContainerNode(name)).toBe(true);
    for (const name of ['ListItem', 'ListMark', 'Task', 'Paragraph', 'List']) expect(isListContainerNode(name)).toBe(false);
  });

  it('parses ordinary Unicode text and standard lists without changing their source identity', () => {
    const grammar = parser.configure(markdownGrammarExtensions);
    const prose = grammar.parse('🍎 Apple\n🍊 Orange');
    expect(prose.topNode.getChild('Paragraph')).not.toBeNull();
    expect(prose.topNode.getChildren('BulletList')).toHaveLength(0);
    const list = grammar.parse('- 🍎 Apple\n- 🍊 Orange');
    expect(list.topNode.getChild('BulletList')?.getChildren('ListItem')).toHaveLength(2);
  });

  it('distinguishes native rules from label-capable divider types', () => {
    expect(DIVIDER_NODE_NAMES).toEqual(['HorizontalRule', 'LabeledHorizontalRule', 'WavyHorizontalRule', 'DoubleHorizontalRule', 'DottedHorizontalRule']);
    for (const name of DIVIDER_NODE_NAMES) {
      expect(isDividerNode(name)).toBe(true);
      expect(canCarryDividerLabel(name)).toBe(name !== 'HorizontalRule');
    }
    expect(isDividerNode('Paragraph')).toBe(false);
    expect(canCarryDividerLabel('Paragraph')).toBe(false);
  });

  it.each([
    ['LabeledHorizontalRule', '--- Chapter ---', '---'],
    ['WavyHorizontalRule', '~--- Chapter ---~', '~---~'],
    ['DoubleHorizontalRule', '=--- Chapter ---=', '=---='],
    ['DottedHorizontalRule', '.--- Chapter ---.', '.---.'],
  ] as const)('uses the existing label matcher for %s', (name, labeled, bare) => {
    expect(dividerLabelForNode(name, labeled)).toBe('Chapter');
    expect(dividerLabelForNode(name, bare)).toBeNull();
    expect(dividerLabelForNode(name, 'ordinary text')).toBeNull();
  });

  it('does not extract labels from native rules, unknown nodes or table delimiters', () => {
    expect(dividerLabelForNode('HorizontalRule', '--- Chapter ---')).toBeNull();
    expect(dividerLabelForNode('Paragraph', '--- Chapter ---')).toBeNull();
    expect(dividerLabelForNode('LabeledHorizontalRule', '--- | ---')).toBeNull();
  });
});
