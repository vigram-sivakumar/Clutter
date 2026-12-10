import { describe, expect, it } from 'vitest';
import { HEADING_NODE_NAMES, isAtxHeadingNode, isSetextHeadingNode, isHeadingNode, headingNodeLevel } from './headingNodes';

describe('shared heading node facts', () => {
  it('enumerates exactly the supported parser names', () => {
    expect(HEADING_NODE_NAMES).toEqual([
      'ATXHeading1', 'ATXHeading2', 'ATXHeading3', 'ATXHeading4',
      'ATXHeading5', 'ATXHeading6', 'SetextHeading1', 'SetextHeading2',
    ]);
  });

  it.each([
    ['ATXHeading1', 1, true], ['ATXHeading2', 2, true], ['ATXHeading3', 3, true],
    ['ATXHeading4', 4, true], ['ATXHeading5', 5, true], ['ATXHeading6', 6, true],
    ['SetextHeading1', 1, false], ['SetextHeading2', 2, false],
  ] as const)('classifies %s with level %i and ATX identity %s', (name, level, atx) => {
    expect(isHeadingNode(name)).toBe(true);
    expect(isAtxHeadingNode(name)).toBe(atx);
    expect(isSetextHeadingNode(name)).toBe(!atx);
    expect(headingNodeLevel(name)).toBe(level);
  });

  it.each(['ATXHeading0', 'ATXHeading7', 'SetextHeading3', 'HeaderMark', 'Paragraph', 'Heading1', 'ATXHeading01', 'constructor', ''])('refuses %s', name => {
    expect(isHeadingNode(name)).toBe(false);
    expect(isAtxHeadingNode(name)).toBe(false);
    expect(isSetextHeadingNode(name)).toBe(false);
    expect(headingNodeLevel(name)).toBeUndefined();
  });
});
