import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { markdownLanguageExtension } from '../markdownLanguage';
import { planStructuralNormalization, structuralBlockNormalization } from './structuralNormalization';
import { sourceBoundaryRoles } from './sourceBlockPartition';

const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
const parsed = (doc: string) => EditorState.create({ doc, extensions: [markdownLanguageExtension(), structuralBlockNormalization()] });
function normalized(doc: string) {
  const before = parsed(doc);
  const repair = planStructuralNormalization(before, null);
  const after = before.update({ changes: repair, filter: false }).state;
  expect(ensureSyntaxTree(after, after.doc.length, 1000)).not.toBeNull();
  expect(planStructuralNormalization(after, null).empty).toBe(true);
  return after;
}

describe('shared structural normalization', () => {
  it('repairs the reported legacy quote after an attachment', () => {
    const source = '![[Attachments/Pasted image 2.png]]\n> This is here\nThis is para line here';
    const after = normalized(source);
    expect(after.doc.toString()).toBe('![[Attachments/Pasted image 2.png]]\n> This is here\n\nThis is para line here');
    expect(sourceBoundaryRoles(after)!.editable.map(unit => unit.kind)).toEqual(['Embed', 'Blockquote', 'Paragraph']);
    expect(sourceBoundaryRoles(after)!.structural.size).toBe(1);
  });

  it.each(['>', '"'])('separates quotes, tables and mixed embeds in one opening plan (%s)', marker => {
    const source = marker + ' Quote\n# Heading\n' + table + '\nBefore ![[Note]] After';
    const after = normalized(source);
    expect(after.doc.toString()).toBe(marker + ' Quote\n\n# Heading\n\n' + table + '\n\nBefore\n![[Note]]\nAfter');
    expect(sourceBoundaryRoles(after)!.structural.size).toBe(3);
  });

  it('preserves extra blanks, explicit multiline quotes and literal code', () => {
    const source = '> First\n> Second\n\n\nAfter\n\n~~~md\n> Quote\nParagraph\n' + table + '\nBefore ![[Note]] After\n~~~';
    expect(normalized(source).doc.toString()).toBe(source);
  });

  it('preserves a protected multiline inline join and marked continuation', () => {
    for (const source of ['> **First\nsecond**', '> First\nunmarked\n> Last', '> First  \nsecond']) {
      expect(normalized(source).doc.toString()).toBe(source);
    }
  });

  it('leaves document edges intact and fills a compact table boundary on both sides', () => {
    expect(normalized(table).doc.toString()).toBe(table);
    expect(normalized('# Heading\n' + table + '\nParagraph').doc.toString()).toBe('# Heading\n\n' + table + '\n\nParagraph');
  });

  it('uses the same directional gap policy during an ordinary edit and paste', () => {
    const source = '" Quote\nParagraph';
    const old = parsed(source);
    expect(old.update({ changes: { from: source.length, insert: '!' }, userEvent: 'input.type' }).newDoc.toString()).toBe('" Quote\n\nParagraph!');
    const before = parsed('');
    expect(before.update({ changes: { from: 0, insert: '# Heading\n' + table + '\nParagraph' }, userEvent: 'input.paste' }).newDoc.toString()).toBe('# Heading\n\n' + table + '\n\nParagraph');
  });

  it('does not rewrite an unrelated compact boundary during typing', () => {
    const source = '" Quote\nParagraph\n\nOther';
    expect(parsed(source).update({ changes: { from: source.length, insert: '!' }, userEvent: 'input.type' }).newDoc.toString()).toBe(source + '!');
  });
});
