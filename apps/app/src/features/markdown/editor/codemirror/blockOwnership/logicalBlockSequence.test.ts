import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import { sourceBlockScopes, sourceBoundaryRoles, type SemanticBlockRange } from './sourceBlockPartition';
import { planSequenceOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { planBoundedLogicalSequences, planLogicalBlockSequence, provesBoundedLogicalSequences, provesNestedLogicalSequence } from './logicalBlockSequence';

const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
const other = '| C | D |\n| --- | --- |\n| 3 | 4 |';
function parsed(doc: string) {
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}
function check(source: string, order: readonly number[], expected: string) {
  const state = parsed(source);
  const units = sourceBoundaryRoles(state)!.editable;
  const desired = order.map(i => units[i]!);
  const plan = planLogicalBlockSequence(state, desired)!;
  expect(plan).not.toBeNull();
  expect(plan.expected).toBe(expected);
  expect(plan.change ? state.changes(plan.change).apply(state.doc).toString() : source).toBe(expected);
  const next = parsed(expected);
  const actual = sourceBoundaryRoles(next)!.editable;
  expect(actual.map(unit => unit.kind)).toEqual(desired.map(unit => unit.kind));
  expect(actual.map(unit => next.sliceDoc(unit.from, unit.to))).toEqual(desired.map(unit => state.sliceDoc(unit.from, unit.to)));
  expect(plan.placements.map(({ from, to }) => expected.slice(from, to))).toEqual(desired.map(unit => state.sliceDoc(unit.from, unit.to)));
  return plan;
}

describe('logical block sequence source planning', () => {
  it('keeps an unchanged imported document byte for byte', () => {
    const source = 'Before\n \t\n' + table + '\n\nAfter';
    expect(check(source, [0, 1, 2], source).change).toBeNull();
  });
  it('moves the table above or below its neighbours without creating an editable blank', () => {
    const source = 'Before\n\n' + table + '\n\nAfter';
    check(source, [1, 0, 2], table + '\n\nBefore\nAfter');
    check(source, [0, 2, 1], 'Before\nAfter\n\n' + table);
  });
  it('moves an ordinary line across a table as a complete unit', () => {
    check(table + '\n\nFirst\nSecond', [1, 0, 2], 'First\n\n' + table + '\n\nSecond');
  });
  it('retains intentional extra blanks and does not reserve one at the document edge', () => {
    check('Before\n\n\n' + table + '\n\nAfter', [1, 0, 2, 3], '\nBefore\n\n' + table + '\n\nAfter');
    check('\n' + table + '\n\nAfter', [1, 0, 2], table + '\n\n\nAfter');
  });
  it('recalculates table-to-table separators once per gap', () => {
    check('Before\n\n' + table + '\n\n' + other, [1, 2, 0], table + '\n\n' + other + '\n\nBefore');
  });
  it('deletes a table and removes only its structural separators', () => {
    check('Before\n\n' + table + '\n\nAfter', [0, 2], 'Before\nAfter');
    check('Before\n\n\n' + table + '\n\nAfter', [0, 1, 3], 'Before\n\nAfter');
  });
  it('duplicates a table with one structural separator between the copies', () => {
    check('Before\n\n' + table + '\n\nAfter', [0, 1, 1, 2], 'Before\n\n' + table + '\n\n' + table + '\n\nAfter');
  });
  it('retains unchanged whitespace outside the edit and supplies relocated coordinates', () => {
    const source = 'Top\n\nBefore\n\n' + table + '\n\nAfter\n\nEnd';
    // The original editable blank after Top is still a logical member;
    // moving a table beside it requires a separate structural blank.
    const plan = check(source, [0, 1, 3, 2, 4, 5, 6], 'Top\n\n\n' + table + '\n\nBefore\nAfter\n\nEnd');
    expect(plan.change!.from).toBeGreaterThan(0);
    expect(plan.change!.to).toBeLessThan(source.length);
  });
  it('refuses to treat a structural separator as a logical member', () => {
    const state = parsed('Before\n\n' + table);
    const roles = sourceBoundaryRoles(state)!;
    expect(planLogicalBlockSequence(state, roles.raw)).toBeNull();
  });
});


describe('contextual separator reconstruction', () => {
  it.each(['# Heading', '- Item', '2. Item'])
    ('recalculates the quote gap for deletion, duplication and an intentional blank beside %s', following => {
      check('> Quote\n\nText\n' + following, [0, 2], '> Quote\n' + following);
      check('> Quote\n' + following, [0, 0, 1], '> Quote\n\n> Quote\n' + following);
      check('> Quote\n\n' + following, [0, 1, 2], '> Quote\n\n' + following);
    });

  it.each(['---', '***', '___', '~---~', '=---=', '.---.', '---Label---'])
    ('uses the same gap on moving, duplicating and deleting %s', divider => {
      check(divider + '\nText', [1, 0], 'Text\n\n' + divider);
      check('Text\n\n' + divider + '\nAfter', [0, 1, 1, 2],
        'Text\n\n' + divider + '\n\n' + divider + '\nAfter');
      check('Text\n\n' + divider + '\nAfter', [0, 2], 'Text\nAfter');
      check('Text\n\n\n' + divider + '\nAfter', [0, 1, 3], 'Text\n\nAfter');
      check(table + '\n\n' + divider + '\nAfter', [0, 2], table + '\n\nAfter');
      check('> Quote\n\nText\n\n' + divider, [0, 2], '> Quote\n\n' + divider);
    });
});

describe('bounded sibling sequence reconstruction', () => {
  function verifyRegion(state: EditorState, region: readonly SemanticBlockRange[],
    desired: readonly SemanticBlockRange[], expected: string, regionSource: string) {
    const plan = planLogicalBlockSequence(state, desired, region);
    expect(plan).not.toBeNull();
    expect(plan!.expected).toBe(regionSource);
    const final = plan!.change ? state.changes(plan!.change).apply(state.doc).toString() : state.doc.toString();
    expect(final).toBe(expected);
    expect(plan!.placements.map(place => final.slice(place.from, place.to))).toEqual(
      desired.map(unit => state.sliceDoc(unit.from, unit.to)));
    expect(plan!.placements.map(place => place.original)).toEqual(desired);
    return plan!;
  }

  function children(state: EditorState, line: number) {
    const scopes = sourceBlockScopes(state)!;
    const parent = scopes.find(scope => scope.range.from === state.doc.line(line).from)!;
    return scopes.filter(scope => scope.parent === parent).map(scope => scope.range);
  }

  it('uses the same reconstruction for a local root swap without rewriting other source', () => {
    const state = parsed('Top\nFirst\nSecond\nEnd');
    const [, first, second] = sourceBoundaryRoles(state)!.editable;
    const plan = verifyRegion(state, [first!, second!], [second!, first!],
      'Top\nSecond\nFirst\nEnd', 'Second\nFirst');
    expect(plan.change).toEqual({ from: first!.from, to: second!.to, insert: 'Second\nFirst' });
  });

  it('reorders genuine siblings with their descendants and preserves the parent marker', () => {
    const state = parsed('- A\n    - B\n        - C\n    - D\n- E');
    const siblings = children(state, 1);
    const expected = '- A\n    - D\n    - B\n        - C\n- E';
    const plan = verifyRegion(state, siblings, [siblings[1]!, siblings[0]!], expected,
      '    - D\n    - B\n        - C');
    expect(plan.change!.from).toBe(state.doc.line(2).from);
    const after = parsed(expected);
    expect(children(after, 1).map(unit => after.sliceDoc(unit.from, unit.to))).toEqual([
      '    - D', '    - B\n        - C',
    ]);
  });

  it('duplicates only the chosen sibling subtree with distinct occurrence placements', () => {
    const state = parsed('- A\n    - B\n        - C\n    - D\n- E');
    const [b, d] = children(state, 1);
    const expected = '- A\n    - B\n        - C\n    - B\n        - C\n    - D\n- E';
    const plan = verifyRegion(state, [b!, d!], [b!, b!, d!], expected,
      '    - B\n        - C\n    - B\n        - C\n    - D');
    expect(plan.placements[0]!.original).toBe(plan.placements[1]!.original);
    expect(plan.placements[0]!.from).not.toBe(plan.placements[1]!.from);
    expect(children(parsed(expected), 1)).toHaveLength(3);
  });

  it.each([
    ['- A\n    - B\n- C', '- A\n- C'],
    ['- A\n    - B', '- A'],
  ])('removes a complete local region with exactly one newline (%s)', (source, expected) => {
    const state = parsed(source);
    verifyRegion(state, children(state, 1), [], expected, '');
  });

  it('does not admit stale scopes, ancestor/child overlap, cross-parent siblings or skipped editable gaps', () => {
    const state = parsed('- A\n    - B\n- C\n    - D');
    const [b] = children(state, 1), [d] = children(state, 3);
    const root = sourceBoundaryRoles(state)!.editable[0]!;
    expect(planLogicalBlockSequence(state, [b!, d!], [b!, d!])).toBeNull();
    expect(planLogicalBlockSequence(state, [root, b!], [root, b!])).toBeNull();
    expect(planLogicalBlockSequence(state, [{ ...b! }], [b!])).toBeNull();
    const gapped = parsed('- A\n    - B\n\n    - C\n- D');
    const siblings = children(gapped, 1);
    expect(siblings.map(unit => unit.kind)).toEqual(['ListItem', 'BlankLine', 'ListItem']);
    const [first, , last] = siblings;
    expect(planLogicalBlockSequence(gapped, [last!, first!], [first!, last!])).toBeNull();
    verifyRegion(gapped, siblings, [...siblings].reverse(), '- A\n    - C\n\n    - B\n- D',
      '    - C\n\n    - B');
  });

  it('keeps equal-looking reordered occurrences distinct without requiring a source rewrite', () => {
    const state = parsed('- A\n    - Same\n    - Same');
    const [first, second] = children(state, 1);
    const plan = verifyRegion(state, [first!, second!], [second!, first!],
      state.doc.toString(), '    - Same\n    - Same');
    expect(plan.change).toBeNull();
    expect(plan.placements[0]!.original).toBe(second);
    expect(plan.placements[1]!.original).toBe(first);
  });
});

describe('bounded root deletion and duplication', () => {
  it.each([
    ['First\n \t\nLast', 0, ' \t\nLast'],
    ['First\n \t\nLast', 2, 'First\n \t'],
    ['First', 0, ''],
  ] as const)('removes only the selected unit and one adjacent newline (%s)', (source, index, expected) => {
    const state = parsed(source);
    const unit = sourceBoundaryRoles(state)!.editable[index]!;
    const plan = planLogicalBlockSequence(state, [], [unit])!;
    expect(plan.expected).toBe('');
    expect(state.changes(plan.change!).apply(state.doc).toString()).toBe(expected);
  });

  it('copies a complete local run in one insertion with occurrence coordinates', () => {
    const state = parsed('Top\nFirst\nSecond\nEnd');
    const [, first, second] = sourceBoundaryRoles(state)!.editable;
    const run = [first!, second!];
    const plan = planLogicalBlockSequence(state, [...run, ...run], run)!;
    expect(plan.change).toEqual({ from: second!.to, to: second!.to, insert: '\nFirst\nSecond' });
    expect(plan.placements.slice(2).map(place => place.original)).toEqual(run);
    expect(state.changes(plan.change!).apply(state.doc).toString()).toBe('Top\nFirst\nSecond\nFirst\nSecond\nEnd');
  });
});

describe('nested structural gap planning', () => {
  it('reuses a proven separator between nested quote and prose without copying it as content', () => {
    const state = parsed('- Parent\n    > Quote\n\n    Text\n- Last');
    const scopes = sourceBlockScopes(state)!;
    const children = scopes.filter(scope => scope.parent === scopes[0]).map(scope => scope.range);
    expect(children.map(unit => unit.kind)).toEqual(['Blockquote', 'Paragraph']);
    const plan = planLogicalBlockSequence(state, [children[0]!, ...children], children)!;
    expect(plan.expected).toBe('    > Quote\n\n    > Quote\n\n    Text');
    expect(plan.placements.map(place => place.original)).toEqual([children[0], ...children]);
    expect(state.changes(plan.change!).apply(state.doc).toString())
      .toBe('- Parent\n    > Quote\n\n    > Quote\n\n    Text\n- Last');
  });
});

describe('bounded sequence hierarchy proof', () => {
  function children(state: EditorState, line: number) {
    const scopes = sourceBlockScopes(state)!;
    const parent = scopes.find(scope => scope.range.from === state.doc.line(line).from)!;
    return scopes.filter(scope => scope.parent === parent).map(scope => scope.range);
  }
  it('validates the actual new subtree occurrences and rejects extra downstream source changes', () => {
    const state = parsed('- Parent\n    - First\n        - Child\n    - Last\n- Outside');
    const siblings = children(state, 1);
    const plan = planLogicalBlockSequence(state, [siblings[1]!, siblings[0]!, siblings[0]!], siblings)!;
    expect(plan).not.toBeNull();
    const next = parsed(state.changes(plan.change!).apply(state.doc).toString());
    expect(provesNestedLogicalSequence(state, next, siblings, plan)).toBe(true);
    expect(children(next, 1).map(unit => next.sliceDoc(unit.from, unit.to))).toEqual([
      '    - Last', '    - First\n        - Child', '    - First\n        - Child',
    ]);
    const changed = parsed(next.doc.toString().replace('Outside', 'Other'));
    expect(provesNestedLogicalSequence(state, changed, siblings, plan)).toBe(false);
    const places = plan.placements;
    // Even a source-equivalent replacement cannot expand the owned edit
    // into an unrelated preceding parent marker.
    const expanded = { from: 0, to: plan.change!.to,
      insert: state.sliceDoc(0, plan.change!.from) + plan.change!.insert };
    expect(provesNestedLogicalSequence(state, next, siblings, {
      ...plan, change: expanded,
    })).toBe(false);
    expect(provesNestedLogicalSequence(state, next, siblings, {
      ...plan, placements: [places[0]!, places[1]!, places[1]!],
    })).toBe(false);
  });

  it('rejects a proposed edit that reparses the exact child bytes outside their parent', () => {
    const state = parsed('- Parent\n    - First\n    - Last\n- Outside');
    const siblings = children(state, 1);
    const plan = planLogicalBlockSequence(state, [...siblings].reverse(), siblings)!;
    expect(plan).not.toBeNull();
    // Source bytes of both children remain intact but an inserted
    // root marker steals their ownership. Exact placement identity
    // alone is not enough; the whole projected hierarchy must agree.
    const insert = '- Other\n' + plan.expected;
    const change = { from: siblings[0]!.from, to: siblings[1]!.to, insert };
    const next = parsed(state.changes(change).apply(state.doc).toString());
    const places = plan.placements.map(place => ({
      ...place, from: place.from + 8, to: place.to + 8,
    }));
    expect(provesNestedLogicalSequence(state, next, siblings, {
      expected: insert, change, placements: places,
    })).toBe(false);
  });

});

describe('exact ancestor endpoint after removing the final child', () => {
  it('retains the complete parent chain before an unrelated following root', () => {
    const state = parsed('- Parent\n    - Mid\n        - Last\n- Outside');
    const scopes = sourceBlockScopes(state)!;
    const last = scopes.find(scope => scope.range.from === state.doc.line(3).from)!.range;
    const plan = planLogicalBlockSequence(state, [], [last])!;
    expect(plan).not.toBeNull();
    const next = parsed(state.changes(plan.change!).apply(state.doc).toString());
    expect(next.doc.toString()).toBe('- Parent\n    - Mid\n- Outside');
    expect(provesNestedLogicalSequence(state, next, [last], plan)).toBe(true);
    const after = sourceBlockScopes(next)!;
    expect(after[0]!.range.to).toBe(next.doc.line(2).to);
    expect(after[1]!.range.to).toBe(next.doc.line(2).to);
    expect(after[2]!.parent).toBeNull();
  });
});

describe('exact ordered-list normalization of bounded nested sequences', () => {
  it('admits only the existing normalization plan when adjacent ordered lists join', () => {
    const state = parsed('- Parent\n    1. One\n    2. Two\n\n    Break\n\n    1. Four\n- Outside');
    const scopes = sourceBlockScopes(state)!;
    const siblings = scopes.filter(scope => scope.parent === scopes[0]).map(scope => scope.range);
    const desired = siblings.filter(unit => unit.kind === 'ListItem');
    expect(desired).toHaveLength(3);
    const plan = planLogicalBlockSequence(state, desired, siblings)!;
    expect(plan).not.toBeNull();
    const changes = state.changes(plan.change!);
    const provisional = parsed(changes.apply(state.doc).toString());
    expect(provesNestedLogicalSequence(state, provisional, siblings, plan)).toBe(true);
    expect(provisional.doc.toString()).toBe('- Parent\n    1. One\n    2. Two\n    1. Four\n- Outside');
    const digits = planSequenceOrderedListNormalization(state, changes, provisional, siblings, plan.placements)!;
    expect(digits).toHaveLength(1);
    const numbered = parsed(provisional.changes(digits).apply(provisional.doc).toString());
    expect(numbered.doc.toString()).toBe('- Parent\n    1. One\n    2. Two\n    3. Four\n- Outside');
    expect(provesNestedLogicalSequence(state, numbered, siblings, plan, 'numbered')).toBe(true);
    expect(provesNestedLogicalSequence(state, provisional, siblings, plan, 'numbered')).toBe(false);
    expect(provesNestedLogicalSequence(state, numbered, siblings, plan)).toBe(false);
    expect(provesNestedLogicalSequence(state,
      parsed(numbered.doc.toString().replace('3. Four', '7. Four')), siblings, plan, 'numbered')).toBe(false);
  });

  it('does not allow arbitrary numeric edits to unrelated ancestors or literal prose', () => {
    const state = parsed('1. Parent\n    - A 2026\n    - B\n2. Outside');
    const scopes = sourceBlockScopes(state)!;
    const siblings = scopes.filter(scope => scope.parent === scopes[0]).map(scope => scope.range);
    const plan = planLogicalBlockSequence(state, [...siblings].reverse(), siblings)!;
    expect(plan).not.toBeNull();
    const source = state.changes(plan.change!).apply(state.doc).toString();
    expect(provesNestedLogicalSequence(state, parsed(source), siblings, plan, 'numbered')).toBe(true);
    for (const changed of [source.replace('1. Parent', '9. Parent'), source.replace('2026', '2027')]) {
      expect(provesNestedLogicalSequence(state, parsed(changed), siblings, plan, 'numbered')).toBe(false);
    }
  });
});

describe('same-list structural occurrence numbering', () => {
  const source = '- Parent\n\n    5. Apple\n    6. Orange\n    7. Banana\n- Outside';
  function check(source: string, desiredIndices: readonly number[], expected: string) {
    const state = parsed(source);
    const scopes = sourceBlockScopes(state)!;
    const siblings = scopes.filter(scope => scope.parent === scopes[0]).map(scope => scope.range);
    const desired = desiredIndices.map(index => siblings[index]!);
    const plan = planLogicalBlockSequence(state, desired, siblings)!;
    expect(plan).not.toBeNull();
    const changes = state.changes(plan.change!);
    const provisional = parsed(changes.apply(state.doc).toString());
    const digits = planSequenceOrderedListNormalization(state, changes, provisional, siblings, plan.placements);
    expect(digits).not.toBeNull();
    const numbered = parsed(provisional.changes(digits!).apply(provisional.doc).toString());
    expect(numbered.doc.toString()).toBe(expected);
    expect(provesNestedLogicalSequence(state, numbered, siblings, plan, 'numbered')).toBe(true);
  }

  it('reorders by occurrence while retaining the list start', () => {
    check(source, [1, 0, 2], '- Parent\n\n    5. Orange\n    6. Apple\n    7. Banana\n- Outside');
  });

  it('duplicates an exact occurrence and shifts its subsequent sequential siblings', () => {
    check(source, [0, 1, 1, 2], '- Parent\n\n    5. Apple\n    6. Orange\n    7. Orange\n    8. Banana\n- Outside');
  });

  it('closes a deleted occurrence without renumbering unrelated lists', () => {
    check(source, [0, 2], '- Parent\n\n    5. Apple\n    6. Banana\n- Outside');
  });

  it('does not convert deliberately irregular numbers into a sequential list', () => {
    check(source.replace('6. Orange', '12. Orange'), [1, 0, 2],
      '- Parent\n\n    12. Orange\n    5. Apple\n    7. Banana\n- Outside');
  });
});

describe('composed bounded hierarchy admission', () => {
  function siblings(state: EditorState, line: number) {
    const scopes = sourceBlockScopes(state)!;
    const parent = scopes.find(scope => scope.range.from === state.doc.line(line).from)!;
    return scopes.filter(scope => scope.parent === parent).map(scope => scope.range);
  }

  it('deletes independent children of distinct parents in one source proposal', () => {
    const state = parsed('- A\n    - B\n    - C\n- D\n    - E\n    - F\n- G');
    const a = siblings(state, 1), d = siblings(state, 4);
    const sequences = [
      { siblings: a, plan: planLogicalBlockSequence(state, [a[0]!], a)! },
      { siblings: d, plan: planLogicalBlockSequence(state, [d[1]!], d)! },
    ];
    const result = planBoundedLogicalSequences(state, sequences)!;
    expect(result).not.toBeNull();
    const next = parsed(result.changes.apply(state.doc).toString());
    expect(next.doc.toString()).toBe('- A\n    - B\n- D\n    - F\n- G');
    expect(provesBoundedLogicalSequences(state, next, sequences, 'numbered')).toBe(true);
    expect(result.placements.map(place => next.sliceDoc(place.from, place.to))).toEqual(['    - B', '    - F']);
    expect(provesBoundedLogicalSequences(state, parsed(next.doc.toString().replace('- G', '- Other')), sequences)).toBe(false);
  });

  it('composes a root and an independent nested duplication without copying unrelated parent text', () => {
    const state = parsed('Intro\n- Parent\n    - Child\n- Last');
    const intro = sourceBoundaryRoles(state)!.selectable[0]!;
    const children = siblings(state, 2);
    const sequences = [
      { siblings: [intro], plan: planLogicalBlockSequence(state, [intro, intro], [intro])! },
      { siblings: children, plan: planLogicalBlockSequence(state, [...children, ...children], children)! },
    ];
    const result = planBoundedLogicalSequences(state, [...sequences].reverse())!;
    expect(result).not.toBeNull();
    const next = parsed(result.changes.apply(state.doc).toString());
    expect(next.doc.toString()).toBe('Intro\nIntro\n- Parent\n    - Child\n    - Child\n- Last');
    expect(result.placements.map(place => next.sliceDoc(place.from, place.to))).toEqual(['Intro', 'Intro', '    - Child', '    - Child']);
    expect(provesBoundedLogicalSequences(state, next, sequences, 'numbered')).toBe(true);
  });

  it('normalizes both actual ordered sibling lists using final mapped occurrences', () => {
    const state = parsed('- A\n\n    5. First\n    6. Last\n- B\n\n    8. First\n    9. Last\n- Outside');
    const a = siblings(state, 1), b = siblings(state, 5);
    const sequences = [a, b].map(units => ({
      siblings: units, plan: planLogicalBlockSequence(state, [units[0]!, units[0]!, units[1]!], units)!,
    }));
    const result = planBoundedLogicalSequences(state, sequences)!;
    expect(result).not.toBeNull();
    const next = parsed(result.changes.apply(state.doc).toString());
    expect(next.doc.toString()).toBe('- A\n\n    5. First\n    6. First\n    7. Last\n- B\n\n    8. First\n    9. First\n    10. Last\n- Outside');
    expect(result.placements.map(place => next.sliceDoc(place.from, place.to))).toEqual([
      '    5. First', '    6. First', '    7. Last', '    8. First', '    9. First', '    10. Last',
    ]);
    expect(provesBoundedLogicalSequences(state, next, sequences, 'numbered')).toBe(true);
  });

  it('refuses ancestor/descendant overlap even if the narrow insertion edits do not overlap', () => {
    const state = parsed('- Parent\n    - Child\n- Outside');
    const parent = sourceBoundaryRoles(state)!.selectable[0]!;
    const children = siblings(state, 1);
    const root = { siblings: [parent], plan: planLogicalBlockSequence(state, [parent, parent], [parent])! };
    const nested = { siblings: children, plan: planLogicalBlockSequence(state, [], children)! };
    expect(planBoundedLogicalSequences(state, [root, nested])).toBeNull();
    expect(planBoundedLogicalSequences(state, [nested, nested])).toBeNull();
  });
});
