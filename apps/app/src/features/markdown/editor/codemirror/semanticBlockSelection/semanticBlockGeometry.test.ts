import { describe, expect, it } from 'vitest';
import { BlockType, type BlockInfo, type EditorView } from '@codemirror/view';
import { semanticBlockBounds } from './semanticBlockGeometry';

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

  it('measures the actual nonempty atomic replacement, not the adjacent spacer', () => {
    const line = part(5, 15, 0, 142, [
      part(5, 5, 0, 12, BlockType.WidgetBefore),
      part(5, 15, 12, 142, BlockType.WidgetRange),
    ]);
    expect(semanticBlockBounds(fakeView(line), { from: 5, to: 15, kind: 'Table' })).toEqual({ top: 12, bottom: 142 });
  });
});
