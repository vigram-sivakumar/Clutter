import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// Source contract: native hover and focus timing still require WebKit acceptance.
it('shares the Earlier action hover colour with keyboard focus, retaining keyboard focus indication', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'DailyNotesList.css'), 'utf8');
  const action = '.daily-notes-earlier-disclosure .button.daily-notes-earlier-disclosure__action';
  const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]+)\}/g), ([, selector, declarations]) => {
    if (selector === undefined || declarations === undefined) {
      throw new Error('Incomplete CSS rule match');
    }
    return { selector: selector.trim(), declarations };
  });
  const resting = rules.find(rule => rule.selector === action)?.declarations;
  expect(resting).toContain('color: var(--foreground-tertiary)');
  expect(resting).toContain('font-size: var(--text-ui-caption)');
  expect(resting).toContain('line-height: var(--lh-ui-caption)');
  expect(resting).not.toContain('transition');
  const buttonCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../components/button/Button.css'), 'utf8');
  expect(buttonCss.match(/\.button--subtle\s*\{([^{}]+)\}/)?.[1]).toContain('transition: color 160ms ease');
  const secondary = rules.filter(rule => rule.declarations.includes('color: var(--foreground-secondary)'));
  expect(secondary.map(rule => rule.selector)).toEqual([action + ":not(:disabled):is(:hover, :focus-visible, :where(html[data-overlay-input='keyboard'] .overlay) :focus)"]);
  expect(secondary[0]?.declarations).toContain('background: transparent');
  const suppressed = rules.find(rule => rule.selector === action + ':not(:disabled)[data-hover-suppressed]:hover');
  expect(suppressed?.declarations).toContain('color: var(--foreground-tertiary)');
  expect(suppressed?.declarations).not.toContain('transition');
  expect(rules.find(rule => rule.selector === '.daily-notes-earlier-disclosure__action:focus-visible')?.declarations)
    .toContain('outline: 2px solid var(--border-accent)');
});
