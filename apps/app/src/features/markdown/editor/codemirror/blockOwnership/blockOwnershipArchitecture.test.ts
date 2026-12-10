import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function code(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('document block ownership layering', () => {
  it('keeps source partition and boundary facts independent of selection, rendering and mutation', () => {
    for (const name of ['sourceBlockPartition', 'sourceLineBoundaries', 'parsedHardBreak', 'listMarkerSource', 'standaloneMediaSource', 'logicalBlockSequence', 'blockInsertionBoundaries']) {
      expect(code('./' + name + '.ts')).not.toMatch(/@codemirror\/view|EditorSelection|StateField|StateEffect|semanticBlockSelection|listMarkerDecoration|embedBlockBoundaries|\.dispatch\(/);
    }
    expect(code('../list/listLineOwnership.ts')).toContain('blockOwnership/listMarkerSource');
    expect(code('../list/listLineOwnership.ts')).not.toContain('listMarkerDecoration');
  });

  it('keeps one partition and shared geometry for selection and spacing', () => {
    expect(code('../semanticBlockSelection/semanticBlockRanges.ts')).toContain('blockOwnership/sourceBlockPartition');
    expect(code('../highlight/separatorScope.ts')).toContain('blockOwnership/sourceBlockPartition');
    expect(code('../highlight/separatorScope.ts')).not.toContain('semanticBlockSelection');
    expect(code('../semanticBlockSelection/semanticBlockRanges.ts')).not.toContain('function buildSemanticBlocks');
    for (const name of ['semanticBlockPaint', 'semanticBlockMouseSelection']) {
      expect(code('../semanticBlockSelection/' + name + '.ts')).toContain('semanticBlockBounds');
    }
  });

  it('uses one replacement-kind fact for geometry, paint and pointer admission', () => {
    for (const name of ['semanticBlockGeometry', 'semanticBlockPaint', 'semanticBlockMouseSelection']) {
      const source = code('../semanticBlockSelection/' + name + '.ts');
      expect(source).toContain('blockOwnership/sourceBlockPartition');
      expect(source).toContain('isReplacementBlockKind(');
      expect(source).not.toMatch(/new Set\(\s*\[\s*['"]Table['"]\s*,\s*['"]Embed['"]\s*,\s*['"]Image['"]/);
    }
  });

  it('shares exact source atom eligibility across source and boundary admission', () => {
    for (const name of ['semanticBlockRanges', 'semanticBlockSelection', 'semanticBlockOperations']) {
      const source = code('../semanticBlockSelection/' + name + '.ts');
      expect(source).toContain('blockOwnership/sourceBlockPartition');
      expect(source).toContain('isAtomicSourceBlockKind(');
      expect(source).not.toMatch(/\[\s*['"]Embed['"]\s*,\s*['"]Image['"]\s*,\s*['"]Table['"]\s*,\s*['"]FencedCode['"]\s*\]\.includes\(/);
    }
  });

  it('shares structural separator policy across source, insertion, paste and operations', () => {
    for (const path of ['./blockInsertionBoundaries.ts', '../paste/pasteTableBoundaries.ts', '../semanticBlockSelection/semanticBlockOperations.ts']) {
      expect(code(path)).toContain('requiresStructuralSeparator(');
    }
    expect(code('./logicalBlockSequence.ts')).toContain('structuralSeparatorSide(');
    expect(code('./sourceBlockPartition.ts')).toContain('STRUCTURAL_SEPARATOR_REQUIREMENTS');
  });

  it('uses shared protected list endpoints and existing clipboard owner', () => {
    for (const path of ['../list/listItemDescendantRange.ts', '../enter/markdownEnterKeymap.ts', '../paste/pasteContext.ts', '../highlight/separatorScope.ts']) {
      expect(code(path)).toContain('ownedListEndLine');
    }
    expect(code('../paste/externalPaste.ts')).toContain('selectedTextCut(');
    expect(code('../paste/externalPaste.ts')).toContain('planSemanticBlockOperation');
  });
});
