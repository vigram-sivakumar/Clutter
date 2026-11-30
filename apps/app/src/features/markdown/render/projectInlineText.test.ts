import { describe, expect, it, vi } from 'vitest';
import { projectSelectedText, projectTagContext, projectDailyNoteSelection } from './projectInlineText';
import { groupTagLineContexts } from '@core/presentation/getTagLineContexts';
import { TagExtractor } from '@core/vault/ingest/extractors/TagExtractor';
import type { Page } from '@core/vault/models';
import { selectCompactBlock } from '@core/presentation/selectCompactBlock';

describe('single-string projection', () => {
  it('flattens nested formatting, code and semantic labels without DOM or activation', () => {
    const activate = vi.fn();
    const value = projectSelectedText('**Strong *italic*** ~~gone~~ ==highlight== `code` [[Page|Alias]] #work [URL](https://example.com)', {
      resolveWikiLink: (_path, alias) => ({ status: 'unresolved', displayLabel: alias!, activate }),
    });
    expect(value).toBe('Strong italic gone highlight code Alias #work URL');
    expect(activate).not.toHaveBeenCalled();
  });

  it('uses original table syntax and exact tag occurrence ranges for header, repeated and distinct cells', () => {
    const markdown = '| Head #work | Other |\n| --- | --- |\n| [[Page\\|Alias]] #work #work | Right #work |\n| [[Page\\|Alias]] #work #work | no |';
    const tags = new TagExtractor().extract(markdown) as unknown as Page['analysis']['tags'];
    const contexts = groupTagLineContexts(markdown, tags, 'work');
    expect(contexts.map(context => context.ranges.length)).toEqual([1, 2, 1, 2]);
    const resolveWikiLink = vi.fn((_path: string, alias: string | null) => ({
      status: 'unresolved' as const, displayLabel: alias!, activate: vi.fn(),
    }));
    expect(contexts.map(context => projectTagContext(context, markdown, { resolveWikiLink }))).toEqual([
      'Head #work', 'Alias #work #work', 'Right #work', 'Alias #work #work',
    ]);
    expect(resolveWikiLink).toHaveBeenCalledWith('Page', 'Alias');
    expect(contexts.flatMap(context => context.ranges).map(range => markdown.slice(range.from, range.to))).toEqual(Array(6).fill('#work'));
    expect(contexts[1]!.cell!.from).not.toBe(contexts[3]!.cell!.from);
  });

  it('decodes transported literal pipes without changing resolved labels', () => {
    const markdown = '| A | B |\n| --- | --- |\n| A \\| B #work | Other |';
    const tags = new TagExtractor().extract(markdown) as unknown as Page['analysis']['tags'];
    const contexts = groupTagLineContexts(markdown, tags, 'work');
    expect(contexts.map(context => projectTagContext(context, markdown))).toEqual(['A | B #work']);
  });

  it('keeps ordinary line grouping and excludes literal code/escaped tags', () => {
    const markdown = 'first #work #work\nnext #work\n`#work` \\#work';
    const tags = new TagExtractor().extract(markdown) as unknown as Page['analysis']['tags'];
    const contexts = groupTagLineContexts(markdown, tags, 'work');
    expect(contexts.map(context => [context.lineText, context.ranges.length])).toEqual([['first #work #work', 2], ['next #work', 1]]);
  });

  it('selects a Daily Note block before projecting and preserves first-line behavior', () => {
    const markdown = '| A | B |\n| --- | --- |\n| one | two |\n\n**First** line\nsecond line';
    const selected = selectCompactBlock(markdown)!;
    expect(projectDailyNoteSelection(selected, markdown)).toBe('First line');
  });
});
