// @vitest-environment jsdom
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { markdownLanguageExtension } from '../markdownLanguage';
import { listLineDecoration } from './listLineDecoration';
import { listMarkerDecoration } from './listMarkerDecoration';

beforeEach(() => localStorage.clear());

const mounted: EditorView[] = [];
afterEach(() => {
  for (const view of mounted.splice(0)) {
    view.destroy();
  }
});

function mount(doc: string): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        markdownLanguageExtension(),
        listMarkerDecoration(),
        listLineDecoration(),
      ],
    }),
    parent,
  });
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  view.dispatch({});
  mounted.push(view);
  return view;
}

describe('Preserve bullet style — the editor marker DOM and CSS', () => {
  const css = readFileSync(resolve(__dirname, '../../MarkdownEditor.css'), 'utf8');

  it('keeps each source marker as real text in the marker box, glyph chosen by marker', () => {
    const view = mount('- dash\n\n+ plus\n\n* star');
    const marks = [...view.dom.querySelectorAll<HTMLElement>('.cm-bullet-list-marker')];

    expect(marks.map((m) => m.textContent)).toEqual(['- ', '+ ', '* ']);
    expect(marks.map((m) => m.getAttribute('data-marker-glyph'))).toEqual(['-', '+', '•']);
    expect(view.state.doc.toString()).toBe('- dash\n\n+ plus\n\n* star');
  });

  it('the dot override applies only in dot mode, to - and + only, and paints the dot rule\'s own weight and offsets', () => {
    const rule = /:root\[data-markdown-bullet-style='dot'\]\s+\.cm-editor\s+\.cm-bullet-list-marker--dash::before,\s*:root\[data-markdown-bullet-style='dot'\]\s+\.cm-editor\s+\.cm-bullet-list-marker--plus::before \{([^}]*)\}/.exec(
      css
    )?.[1];

    expect(rule).toBeDefined();
    expect(rule).toContain("content: '•'");
    const dot = /\.cm-editor \.cm-bullet-list-marker--dot::before \{([^}]*)\}/.exec(css)![1]!;
    for (const declaration of dot.split(';').map((d) => d.trim()).filter(Boolean)) {
      expect(rule).toContain(declaration);
    }
    expect(css).not.toMatch(/data-markdown-bullet-style='dot'\][^{]*cm-bullet-list-marker--dot/);
  });

  it('keeps start-aligned source boxes without optical padding or horizontal flex centring', () => {
    const shared = /\.cm-editor \.cm-list-marker,\s*\.cm-editor \.cm-bullet-list-marker \{([^}]+)\}/.exec(css)?.[1];
    expect(shared).toContain('display: inline-block');
    expect(shared).toContain('text-align: start');
    expect(shared).toContain('text-indent: 0');
    const ordered = /\.cm-editor \.cm-ordered-list-marker \{([^}]+)\}/.exec(css)?.[1];
    expect(ordered).toContain('min-width: var(--md-list-marker-width)');
    expect(ordered).not.toMatch(/padding|justify-content/);
    const glyph = /\.cm-editor \.cm-bullet-list-marker--glyph::before \{([^}]+)\}/.exec(css)?.[1];
    expect(glyph).toContain('content: attr(data-marker-glyph)');
    expect(glyph).toContain('inset-inline-start: 0');
    expect(glyph).not.toMatch(/justify-content/);
    const task = /\.cm-editor \.cm-task-checkbox \{([^}]+)\}/.exec(css)?.[1];
    expect(task).toContain('align-items: center');
    expect(task).toContain('justify-content: flex-start');
    expect(task).toContain('width: var(--md-marker-width)');
    expect(task).toContain('height: var(--md-marker-height)');
  });

  it('does not reach ordered or task markers', () => {
    const dotRules = css.match(/:root\[data-markdown-bullet-style='dot'\][^{]*\{/g) ?? [];

    expect(dotRules.join('')).not.toMatch(/ordered|task/);
  });
});
