import { describe, expect, it } from 'vitest';

import { lastUnescapedSlashOffset, scanWikiLink, scanWikiLinkSource } from './wikiLinkScanner';

/**
 * Pure scanner tests — no CM6/Lezer runtime involved. Every case is a
 * worked example from the WikiLink grammar research
 * (docs/archive/legacy/editor-research/clutter-editor-wikilink-grammar.md and its
 * corrections addendum), traced by hand against the algorithm before this
 * file was written, not reverse-engineered from the implementation.
 */

describe('scanWikiLink — successful matches', () => {
  it('parses a bare path with no alias', () => {
    const text = '[[Projects/Project A]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'Projects/Project A', alias: null, end: text.length, pipeIndex: null });
  });

  it('parses a path with a local alias', () => {
    const text = '[[Projects/Project A|2026 project]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({
      path: 'Projects/Project A',
      alias: '2026 project',
      end: text.length,
      pipeIndex: text.indexOf('|'),
    });
  });

  it('an escaped pipe is not a separator — the whole thing is one path segment', () => {
    const text = '[[Notes \\| Ideas]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'Notes | Ideas', alias: null, end: text.length, pipeIndex: null });
  });

  it('an unescaped pipe is the separator, even surrounded by spaces — raw, untrimmed text is preserved', () => {
    // The scanner is a faithful, lenient reader: it does not trim
    // incidental whitespace — that's the writer's job (wikiLinkSerialize.ts),
    // per "lenient reader, strict writer". A trailing space before the
    // separator, and a leading space after it, are preserved exactly.
    const text = '[[Notes | Ideas]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'Notes ', alias: ' Ideas', end: text.length, pipeIndex: text.indexOf('|') });
  });

  it('an escaped pipe inside the alias resolves to a literal pipe in the alias value', () => {
    const text = '[[Notes | Ideas \\| 2026]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({
      path: 'Notes ',
      alias: ' Ideas | 2026',
      end: text.length,
      pipeIndex: text.indexOf('|'),
    });
  });

  it('only the first unescaped pipe is a separator — [[A|B|C]] means path=A, alias=B|C', () => {
    const text = '[[A|B|C]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'A', alias: 'B|C', end: text.length, pipeIndex: text.indexOf('|') });
  });

  it('[[foo||bar]] resolves via the same rule with no special-casing: path=foo, alias=|bar', () => {
    const text = '[[foo||bar]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'foo', alias: '|bar', end: text.length, pipeIndex: text.indexOf('|') });
  });

  it('a doubled-escaped bracket pair produces a literal ]] inside the path', () => {
    const text = '[[A\\]\\]B]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'A]]B', alias: null, end: text.length, pipeIndex: null });
  });

  it('an escape of a non-punctuation character is not recognized — both characters stay literal', () => {
    const text = '[[foo\\q]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'foo\\q', alias: null, end: text.length, pipeIndex: null });
  });

  it('a literal backslash is written doubled', () => {
    const text = '[[A\\\\B]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'A\\B', alias: null, end: text.length, pipeIndex: null });
  });
});

describe('scanWikiLink — continuation lookahead defers to Link/Image', () => {
  it('[[foo]](url) is not claimed — a valid link continuation follows the close', () => {
    expect(scanWikiLink('[[foo]](url)', 0)).toBeNull();
  });

  it('[[foo]][ref] is not claimed — a valid reference continuation follows the close', () => {
    expect(scanWikiLink('[[foo]][ref]', 0)).toBeNull();
  });

  it('a plain trailing character with no continuation is claimed normally', () => {
    const text = '[[foo]] bar';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'foo', alias: null, end: 7, pipeIndex: null });
  });
});

describe('scanWikiLink — all-or-nothing: malformed input never produces a partial result', () => {
  it.each([
    ['[[', 'nothing after the opening'],
    ['[[foo', 'no closer at all'],
    ['[[foo|', 'separator with nothing after it'],
    ['[[foo|bar', 'alias content but no closer'],
  ])('%s (%s) returns null, not a partial match', (text) => {
    expect(scanWikiLink(text, 0)).toBeNull();
  });

  it('[[foo\\]] is one character short of a valid close and fails entirely', () => {
    // \] escapes to a literal ']', leaving a single unpaired ']' — not a
    // valid two-character closer. Traced explicitly in the grammar
    // research as the case most likely to look right but not be.
    expect(scanWikiLink('[[foo\\]]', 0)).toBeNull();
  });

  it('[[foo\\]]] (one more bracket) closes correctly with the escaped bracket as literal path content', () => {
    const text = '[[foo\\]]]';
    const match = scanWikiLink(text, 0);
    expect(match).toEqual({ path: 'foo]', alias: null, end: text.length, pipeIndex: null });
  });
});

describe('scanWikiLink — never crosses a physical line break', () => {
  // @lezer/markdown joins a lazy-continuation paragraph's lines with a
  // literal `\n` before inline-parsing it, so scanWikiLink can be handed
  // text containing one even though `\n` never appears in the *editor's*
  // own single-line content model. A cross-line WikiLink node would
  // reach wikiLinkLivePreview.ts's ViewPlugin-sourced Decoration.replace()
  // and CM6 throws "Decorations that replace line breaks may not be
  // specified via plugins" for that — see docs/decisions/editor-decision-log.md.
  it('a `[[` left unclosed by a newline before the `]]` is not matched — the whole thing is invalid, same as any other unterminated match', () => {
    expect(scanWikiLink('[[Some Page\nName]]', 0)).toBeNull();
  });

  it('an alias split by a newline is likewise not matched', () => {
    expect(scanWikiLink('[[Page|Alias\nText]]', 0)).toBeNull();
  });

  it('a newline before any closer at all is not matched', () => {
    expect(scanWikiLink('[[Some Page\n', 0)).toBeNull();
  });
});

describe('scanWikiLink — rejects non-WikiLink input outright', () => {
  it('returns null for a single bracket', () => {
    expect(scanWikiLink('[text](url)', 0)).toBeNull();
  });

  it('returns null when startIndex does not point at [[', () => {
    expect(scanWikiLink('x[[foo]]', 0)).toBeNull();
  });
});

describe('lastUnescapedSlashOffset', () => {
  it('returns null for a reference with no folder component', () => {
    expect(lastUnescapedSlashOffset('Note')).toBeNull();
  });

  it('returns null for an empty reference', () => {
    expect(lastUnescapedSlashOffset('')).toBeNull();
  });

  it('finds the single slash in a one-level path', () => {
    expect(lastUnescapedSlashOffset('Projects/Note')).toBe(8);
  });

  it('finds the LAST slash in a nested path, not the first', () => {
    const text = 'Projects/Project A/Note';
    expect(lastUnescapedSlashOffset(text)).toBe(text.lastIndexOf('/'));
  });

  it('does not count an escaped slash as a separator', () => {
    // "A\/B" — one literal "A/B" filename, no real folder component.
    expect(lastUnescapedSlashOffset('A\\/B')).toBeNull();
  });

  it('finds a real slash that follows an escaped one', () => {
    // "A\/B/Note" — literal "A/B" is the folder, "Note" the filename; the
    // real (unescaped) separator is the second "/".
    const text = 'A\\/B/Note';
    expect(lastUnescapedSlashOffset(text)).toBe(text.lastIndexOf('/'));
  });

  it('does not throw on a trailing backslash with nothing after it', () => {
    expect(lastUnescapedSlashOffset('Note\\')).toBeNull();
  });
});

describe('explicit table WikiLink transport', () => {
  it('distinguishes an alias separator in table context from a literal pipe in prose', () => {
    const text = 'prefix [[Folder/Note\\|Label]] after';
    const start = text.indexOf('[[');
    const end = text.indexOf(']]') + 2;
    expect(scanWikiLink(text, start, 'table')).toEqual({
      path: 'Folder/Note', alias: 'Label', pipeIndex: text.indexOf('|'), end,
    });
    expect(scanWikiLink(text, start)).toEqual({
      path: 'Folder/Note|Label', alias: null, pipeIndex: null, end,
    });
  });

  it('decodes literal pipes and backslashes without losing raw offsets', () => {
    const slash = String.fromCharCode(92);
    const text = '[[A' + slash.repeat(3) + '|B' + slash.repeat(5) + '|C' + slash + '|D' + slash.repeat(3) + '|E]]';
    expect(scanWikiLink(text, 0, 'table')).toEqual({
      path: 'A|B' + slash, alias: 'C|D|E',
      pipeIndex: text.indexOf('|', text.indexOf('|') + 1), end: text.length,
    });
  });

  it.each(['[[A|B]]', '[[A\\\\|B]]', '[[A\\|B]', '[[A\\|B]](url)', '[[A\\|B\nC]]'])(
    'refuses invalid or incomplete table source %s', (source) => {
      expect(scanWikiLink(source, 0, 'table')).toBeNull();
    },
  );

  it('keeps non-pipe CommonMark escapes and later alias pipes literal', () => {
    const text = '[[A\\]B\\q\\|C\\|D]]';
    expect(scanWikiLink(text, 0, 'table')).toEqual({
      path: 'A]B\\q', alias: 'C|D', pipeIndex: text.indexOf('|'), end: text.length,
    });
  });
});

describe('WikiLink raw source ranges', () => {
  it.each([1, 5])('keeps the table transport separator out of the reference span (%i slashes)', count => {
    const slash = String.fromCharCode(92);
    const text = 'before [[Note' + slash.repeat(count) + '|Alias]] after';
    const match = scanWikiLinkSource(text, text.indexOf('[['), 'table')!;
    expect(text.slice(match.referenceFrom, match.referenceTo)).toBe('Note' + slash.repeat(count - 1));
    expect(text.slice(match.separatorFrom!, match.aliasFrom!)).toBe(slash + '|');
    expect(text.slice(match.aliasFrom!, match.aliasTo!)).toBe('Alias');
    expect(text.slice(match.aliasTo!, match.end)).toBe(']]');
  });
});
