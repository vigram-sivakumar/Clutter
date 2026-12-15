import { describe, expect, it } from 'vitest';
import { parser } from '@lezer/markdown';
import { markdownGrammarExtensions } from './markdownGrammarExtensions';

const configured = parser.configure(markdownGrammarExtensions);
function urls(source: string): string[] {
  const result: string[] = [];
  configured.parse(source).iterate({
    enter(node) {
      if (node.name === 'URL') result.push(source.slice(node.from, node.to));
    },
  });
  return result;
}

describe('shared web URL source boundaries', () => {
  it.each([
    'https://example.com?q=a%20b&x=1',
    'http://example.com#section',
    'https://example.com:8443?q=one#part',
    'www.example.com?x=1',
    'example.com?q=a%20b&x=1',
    'https://example.com/path?q=a%20b&x=1',
    'https://example.com?q=a(b)',
    'https://example.com?q=1/2',
  ])('recognises the complete source of %s', url => {
    expect(urls('Before ' + url + ' after')).toEqual([url]);
  });

  it('preserves surrounding punctuation and Markdown marks', () => {
    expect(urls('(https://example.com?q=1).')).toEqual(['https://example.com?q=1']);
    expect(urls('**https://example.com?q=1**')).toEqual(['https://example.com?q=1']);
    expect(urls('[https://example.com?q=1](https://example.org)')).toEqual([
      'https://example.com?q=1', 'https://example.org',
    ]);
  });

  it('does not link literal code or technical filenames', () => {
    expect(urls('`https://example.com?q=1`')).toEqual([]);
    expect(urls('notes.md build.sh main.rs libfoo.so')).toEqual([]);
  });

  it('preserves native explicit link, image, angle autolink and email ranges', () => {
    expect(urls('[label](https://example.com?q=1)')).toEqual(['https://example.com?q=1']);
    expect(urls('![alt](https://example.com?q=1)')).toEqual(['https://example.com?q=1']);
    expect(urls('<https://example.com?q=1>')).toEqual(['https://example.com?q=1']);
    expect(urls('foo@example.com')).toEqual(['foo@example.com']);
  });
});
