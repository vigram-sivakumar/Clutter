import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { allowsEmbedBlockPresentation } from './embedBlockPresentation';

describe('embed block presentation eligibility', () => {
  it.each([
    ['![[Note]]', 0, true],
    ['  ![[Note]]  ', 2, true],
    ['Before ![[Note]]', 7, false],
    ['![[Note]] after', 0, false],
  ] as const)('keeps editable and passive policy for %s', (doc, from, standalone) => {
    const source = { from, to: from + '![[Note]]'.length };
    expect(allowsEmbedBlockPresentation(EditorState.create({ doc }), source)).toBe(standalone);
    expect(allowsEmbedBlockPresentation(EditorState.create({ doc, extensions: [EditorState.readOnly.of(true)] }), source)).toBe(true);
  });
});
