import { describe, expect, it } from 'vitest';
import { DIVIDER_NODE_NAMES } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { HEADING_NODE_NAMES } from '@core/vault/ingest/grammar/headingNodes';
import { BLOCK_DEFINITIONS, type CanonicalBlockKind } from './structuralBlockPolicy';
import { isParsedRootBlockKind, isAtomicSourceBlockKind, isReplacementBlockKind,
  requiresTerminalEditableLine, requiresStructuralSeparator } from './sourceBlockPartition';

describe('static block capabilities', () => {
  const roots = ['Paragraph', ...HEADING_NODE_NAMES, 'Blockquote', 'ClutterQuote', 'FencedCode',
    'CodeBlock', ...DIVIDER_NODE_NAMES, 'Table', 'EmojiList', 'HTMLBlock', 'LinkReference', 'ListItem'];
  const atoms = ['Embed', 'Image', 'Table', 'FencedCode'];
  const replacements = ['Embed', 'Image', 'Table'];
  const terminal = ['Embed', 'Image', 'Table', 'FencedCode'];
  const separated = ['Table', 'Blockquote', 'ClutterQuote', 'CodeBlock', 'HorizontalRule'];

  it('preserves every existing canonical kind and independent capability', () => {
    expect(Object.keys(BLOCK_DEFINITIONS).sort()).toEqual([...roots, 'Embed', 'Image', 'BlankLine'].sort());
    for (const kind of [...roots, 'Embed', 'Image', 'BlankLine']) {
      expect(isParsedRootBlockKind(kind), kind).toBe(roots.includes(kind));
      expect(isAtomicSourceBlockKind(kind), kind).toBe(atoms.includes(kind));
      expect(isReplacementBlockKind(kind), kind).toBe(replacements.includes(kind));
      expect(requiresTerminalEditableLine(kind), kind).toBe(terminal.includes(kind));
      expect(requiresStructuralSeparator(kind as CanonicalBlockKind), kind).toBe(separated.includes(kind));
    }
  });

  it.each(['Unknown', 'Document', 'BulletList', 'constructor', 'toString', '__proto__'])(
    'rejects unsupported canonical name %s', kind => {
      expect(isParsedRootBlockKind(kind)).toBe(false);
      expect(isAtomicSourceBlockKind(kind)).toBe(false);
      expect(isReplacementBlockKind(kind)).toBe(false);
      expect(requiresTerminalEditableLine(kind)).toBe(false);
    });
});
