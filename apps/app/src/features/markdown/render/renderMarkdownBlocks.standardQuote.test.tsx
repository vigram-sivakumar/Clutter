// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderMarkdownBlocks } from './renderMarkdownBlocks';
import { extractPreviewBlocks } from './extractPreviewBlocks';

afterEach(() => {
  cleanup();
});

function renderBlocks(markdown: string): HTMLElement {
  return render(<div>{renderMarkdownBlocks(markdown, {})}</div>).container.firstElementChild as HTMLElement;
}

describe('renderMarkdownBlocks — standard Markdown quotes', () => {
  it('renders a blockquote with no marker text', () => {
    const root = renderBlocks('> quoted line');
    expect(root.querySelector('blockquote.markdown-blocks__quote')?.textContent).toBe('quoted line');
    expect(root.textContent).not.toContain('>');
  });

  it('keeps several marked lines in one blockquote', () => {
    const root = renderBlocks('> one\n> two\n> three');
    expect(root.querySelectorAll('blockquote')).toHaveLength(1);
    expect(root.textContent).not.toContain('>');
    expect(root.textContent).toContain('one');
    expect(root.textContent).toContain('three');
  });

  it('renders nested standard quotes', () => {
    const root = renderBlocks('> outer\n>> inner');
    expect(root.querySelector('blockquote blockquote')?.textContent).toContain('inner');
  });

  it('preserves lazy continuation and respects a structural separator', () => {
    const separated = renderBlocks('> quoted\n\nplain');
    expect(separated.querySelector('blockquote')?.textContent).toBe('quoted');
    expect(separated.querySelector(':scope > p')?.textContent).toBe('plain');
    const continued = renderBlocks('> quoted\nplain');
    expect(continued.querySelectorAll('blockquote')).toHaveLength(1);
    expect(continued.querySelector('blockquote')?.textContent).toContain('plain');
  });

  it.each(['"Hello" she said', '" plain'])('renders literal quotation marks as prose: %s', source => {
    const root = renderBlocks(source);
    expect(root.querySelector('blockquote')).toBeNull();
    expect(root.querySelector('p')?.textContent).toBe(source);
  });

  it('recognises a quote block in the compact preview', () => {
    const names = extractPreviewBlocks('intro\n\n> a quote\n\nafter').blocks.map(block => block.name);
    expect(names).toEqual(['Paragraph', 'Blockquote', 'Paragraph']);
  });
});
