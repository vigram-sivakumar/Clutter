import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { markdownLanguageExtension } from './markdownLanguage';
import { visibleStructuralNodes } from './visibleStructuralNodes';

const doc = ['Before', '', '```js', 'one', 'two', '```', '', '- [x] Task', '', '- Item', '', 'After'].join('\n');
function fixture() {
  return {
    state: EditorState.create({ doc, extensions: [markdownLanguageExtension()] }),
    visibleRanges: [{ from: 0, to: doc.length }],
  };
}

describe('shared visible structural queries', () => {
  it('shares one snapshot across consumers and selection-only state revisions', () => {
    const view = fixture();
    const before = visibleStructuralNodes(view);
    expect(before.FencedCode).toHaveLength(1);
    expect(before.ListItem).toHaveLength(2);
    expect(visibleStructuralNodes(view)).toBe(before);
    view.state = view.state.update({ selection: { anchor: doc.length } }).state;
    expect(visibleStructuralNodes(view)).toBe(before);
    expect(visibleStructuralNodes(fixture())).not.toBe(before);
  });

  it('invalidates on source revision and changed visible ranges', () => {
    const view = fixture();
    const before = visibleStructuralNodes(view);
    view.state = view.state.update({ changes: { from: 0, insert: 'Prefix\n\n' } }).state;
    const changed = visibleStructuralNodes(view);
    expect(changed).not.toBe(before);
    expect(changed.FencedCode[0]!.from).toBe(before.FencedCode[0]!.from + 8);
    view.visibleRanges = [{ from: 0, to: 4 }];
    const clipped = visibleStructuralNodes(view);
    expect(clipped).not.toBe(changed);
    expect(clipped.FencedCode).toHaveLength(0);
    expect(clipped.ListItem).toHaveLength(0);
  });

  it('deduplicates ancestors across disjoint ranges and compares coordinates rather than array identity', () => {
    const view = fixture();
    view.visibleRanges = [
      { from: doc.indexOf('one'), to: doc.indexOf('one') + 2 },
      { from: doc.indexOf('two'), to: doc.indexOf('two') + 2 },
    ];
    const snapshot = visibleStructuralNodes(view);
    expect(snapshot.FencedCode).toHaveLength(1);
    view.visibleRanges = view.visibleRanges.map(range => ({ ...range }));
    expect(visibleStructuralNodes(view)).toBe(snapshot);
    view.visibleRanges[0]!.to++;
    expect(visibleStructuralNodes(view)).not.toBe(snapshot);
  });
});
