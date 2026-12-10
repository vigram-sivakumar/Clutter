import { describe, expect, it } from 'vitest';
import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';
import { semanticBlockBounds } from './semanticBlockGeometry';
import { isReplacementBlockKind } from '../blockOwnership/sourceBlockPartition';

function part(from: number, to: number, top: number, bottom: number, type: BlockInfo['type']): BlockInfo {
  return { from, to, top, bottom, height: bottom - top, length: to - from, type } as BlockInfo;
}

function fakeView(line: BlockInfo): EditorView {
  return { lineBlockAt: () => line } as unknown as EditorView;
}

describe('shared semantic paint and sweep geometry', () => {
  it('excludes leading and trailing separator widgets from prose', () => {
    const line = part(5, 10, 0, 44, [
      part(5, 5, 0, 12, BlockType.WidgetBefore),
      part(5, 10, 12, 32, BlockType.Text),
      part(10, 10, 32, 44, BlockType.WidgetAfter),
    ]);
    expect(semanticBlockBounds(fakeView(line), { from: 5, to: 10, kind: 'Paragraph' })).toEqual({ top: 12, bottom: 32 });
  });

  it.each(['Table', 'Embed', 'Image'] as const)('measures the actual nonempty %s replacement, not the adjacent spacer', (kind) => {
    const line = part(5, 15, 0, 142, [
      part(5, 5, 0, 12, BlockType.WidgetBefore),
      part(5, 15, 12, 142, BlockType.WidgetRange),
    ]);
    expect(semanticBlockBounds(fakeView(line), { from: 5, to: 15, kind })).toEqual({ top: 12, bottom: 142 });
  });

  it.each(['Paragraph', 'FencedCode', 'ListItem', 'Blockquote', 'CodeBlock'] as const)('keeps native %s line geometry even when a nonempty widget is present', (kind) => {
    const line = part(5, 15, 0, 142, [
      part(5, 15, 0, 100, BlockType.WidgetRange),
      part(5, 15, 100, 142, BlockType.Text),
    ]);
    expect(semanticBlockBounds(fakeView(line), { from: 5, to: 15, kind })).toEqual({ top: 100, bottom: 142 });
  });
});

describe('canonical replacement block kind eligibility', () => {
  it.each(['Table', 'Embed', 'Image'])('admits %s as a potential replacement', (kind) => {
    expect(isReplacementBlockKind(kind)).toBe(true);
  });

  it.each([
    'Paragraph', 'BlankLine', 'ATXHeading1', 'ATXHeading2', 'ATXHeading3',
    'ATXHeading4', 'ATXHeading5', 'ATXHeading6', 'SetextHeading1', 'SetextHeading2',
    'Blockquote', 'ClutterQuote', 'FencedCode', 'CodeBlock', 'HorizontalRule',
    'LabeledHorizontalRule', 'WavyHorizontalRule', 'DoubleHorizontalRule',
    'DottedHorizontalRule', 'EmojiList', 'ListItem', 'HTMLBlock', 'LinkReference',
    'BulletList', 'OrderedList', 'Task', 'Unknown', '',
  ])('does not treat %s as a root replacement', (kind) => {
    expect(isReplacementBlockKind(kind)).toBe(false);
  });
});
