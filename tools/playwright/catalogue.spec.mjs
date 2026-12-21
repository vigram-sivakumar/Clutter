import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toId, storyNameFromExport } from 'storybook/internal/csf';
import { openStory, storyIndex } from './storyHarness.mjs';

// Catalogue contract: every story renders its real production component without runtime errors (a story's
// own `play` function must also finish) and has no unlisted axe violations, in both themes. Stories are
// discovered from the story files so each one is a separately reported test.

const storiesDir = fileURLToPath(new URL('../storybook/stories/', import.meta.url));
const stories = readdirSync(storiesDir)
  .filter((name) => name.endsWith('.stories.jsx'))
  .flatMap((name) => {
    const source = readFileSync(storiesDir + name, 'utf8');
    const title = source.match(/export default\s*{[^}]*?title:\s*'([^']+)'/s)?.[1];
    if (!title) throw Error(`${name} has no literal default title`);
    return [...source.matchAll(/^export const (\w+)\s*=/gm)].map((match) => ({
      id: toId(title, storyNameFromExport(match[1])),
      file: name,
    }));
  });

/**
 * Document-level axe rules that cannot apply to an isolated component fragment (a story is not a page).
 * The whole body is still scanned so portaled overlays, which live outside #storybook-root, are covered.
 */
const FRAGMENT_RULES = ['landmark-one-main', 'page-has-heading-one', 'region'];

/** Storybook's a11y addon also runs axe inside the preview after each render; wait out an overlapping run. */
async function scan(page) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await new AxeBuilder({ page }).disableRules(FRAGMENT_RULES).analyze();
    } catch (error) {
      if (attempt >= 8 || !String(error.message).includes('already running')) throw error;
      await page.waitForTimeout(250);
    }
  }
}

/**
 * Real axe findings that exist in production components today, recorded so the contract passes honestly
 * without hiding them: Phase 3 fixes the owner and deletes the entry. A fixed entry fails as stale.
 * Keyed by story id → { rule id: reason }.
 */
const ENTRY_NESTED = {
  'nested-interactive': 'Entry is role=button and holds focusable descendants (tree caret, row actions)',
};
const PICKER_PARENT = {
  'aria-required-parent': 'PickerList rows are role=menuitem outside any role=menu/group parent',
};
const MUTED_TEXT = (what) => ({ 'color-contrast': `${what} is below 4.5:1 in the shipped palette (design owner decision needed)` });
const KNOWN_A11Y = {
  'components-calendar--month': MUTED_TEXT('Calendar year label and today date'),
  'components-calendar--week': MUTED_TEXT('Calendar year label and today date'),
  'components-calendar--monday-start': MUTED_TEXT('Calendar year label and today date'),
  'components-calendar--no-selection': MUTED_TEXT('Calendar year label and today date'),
  'components-calendar--select-and-navigate': MUTED_TEXT('Calendar year label and today date'),
  'components-calendar--mode-toggle': MUTED_TEXT('Calendar year label and today date'),
  'components-calendar--grid-keyboard-navigation': MUTED_TEXT('Calendar year label and today date'),
  'components-media-and-text--unsplash-browse': MUTED_TEXT('Unsplash picker credit and Shuffle text'),
  'components-entry--states': ENTRY_NESTED,
  'components-entry--tree-levels': ENTRY_NESTED,
  'components-entry--activation': ENTRY_NESTED,
  'components-entry--caret-toggle-is-not-row-activation': ENTRY_NESTED,
  'components-entry--hosted-menu-trigger': ENTRY_NESTED,
  'components-entry--context-menu-opens-row-menu-and-returns-focus': ENTRY_NESTED,
  'components-entry--context-menu-is-ignored-where-rows-are-not-menu-hosts': ENTRY_NESTED,
  'components-pickers--folder-tree': PICKER_PARENT,
  'components-pickers--flat-notes-with-sections': PICKER_PARENT,
  'components-pickers--search-filters-and-selects': PICKER_PARENT,
  'components-pickers--keyboard-selection': PICKER_PARENT,
  'components-pickers--card': PICKER_PARENT,
  'components-pickers--move-destination': PICKER_PARENT,
  'components-pickers--move-destination-with-spaces': {
    ...PICKER_PARENT,
    'label-content-name-mismatch': 'Space selector aria-label "Destination Space" omits its visible Space name',
  },
  // MenuGroupTitle's trailing/back Button is a plain button inside role="menu", which axe does not allow.
  // Production path: every OverflowMenu replacement panel (Sort by, Properties).
  'components-overflowmenu--panel-open': { 'aria-required-children': 'panel title back button inside role=menu' },
  'components-menu-parts--group-title-with-action': { 'aria-required-children': 'group title trailing button inside role=menu' },
};

/** Stories whose pixels are nondeterministic or capture nothing visual, with the reason. */
const NOT_VISUAL = {};

for (const theme of ['light', 'dark']) {
  for (const { id } of stories) {
    test(`@contract ${id} renders and passes axe (${theme})`, async ({ page }) => {
      const problems = await openStory(page, id, { theme });
      expect(problems, 'render, play function or console errors').toEqual([]);
      // Contract: whatever opens a popup (menu, dialog, listbox) must say whether it is open.
      const popupWithoutState = await page.evaluate(() =>
        [...document.querySelectorAll('[aria-haspopup]:not([aria-haspopup="false"])')]
          .filter((node) => !['true', 'false'].includes(node.getAttribute('aria-expanded')))
          .map((node) => `${node.tagName.toLowerCase()}[aria-label="${node.getAttribute('aria-label') ?? node.textContent.trim().slice(0, 30)}"]`)
      );
      expect(popupWithoutState, 'aria-haspopup controls without a boolean aria-expanded').toEqual([]);
      const { violations } = await scan(page);
      const known = KNOWN_A11Y[id] ?? {};
      const unexpected = violations.filter((violation) => !(violation.id in known));
      expect(
        unexpected.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
        'unlisted axe violations'
      ).toEqual([]);
      const stale = Object.keys(known).filter((rule) => !violations.some((v) => v.id === rule));
      expect(stale, 'known a11y entries that no longer occur: delete them').toEqual([]);
    });
  }
}

test('@contract the story files and the Storybook index list the same stories', async ({ request }) => {
  const indexed = (await storyIndex(request)).map((entry) => entry.id).sort();
  expect(indexed).toEqual(stories.map((story) => story.id).sort());
});

for (const theme of ['light', 'dark']) {
  for (const { id } of stories) {
    if (id in NOT_VISUAL) continue;
    test(`@visual ${id} (${theme})`, async ({ page }) => {
      const problems = await openStory(page, id, { theme });
      expect(problems).toEqual([]);
      await expect(page).toHaveScreenshot([theme, `${id}.png`], {
        animations: 'disabled',
        caret: 'hide',
        fullPage: true,
      });
    });
  }
}
