/** Shared steps for the atomic-save real-app specs. */
import fs from 'node:fs';
import path from 'node:path';
import { testIds } from '../../../../apps/app/src/shared/testing/selectors';

export const HOME = process.env.CLUTTER_FAKE_HOME as string;

export async function registerSpace(root: string): Promise<void> {
  await browser.execute((value: string) => localStorage.setItem('clutter.spaces.v1', JSON.stringify({ paths: [value], activePath: value })), root);
  await browser.refresh();
}

/**
 * Select the persisted fixture identity, not whichever row or editor happened
 * to mount first. Startup may initially display today's Daily Note.
 * The selected row and unique main editor body must agree before any edit.
 */
export async function openNote(pageId: string, expectedBody: string): Promise<void> {
  const tab = await $(`[data-testid="${testIds.sidebar.tab('notes')}"]`);
  await tab.waitForExist({ timeout: 30000 });
  await tab.click();
  const selector = `[data-testid="${testIds.sidebar.noteItem(pageId)}"]`;
  const item = await $(selector);
  await item.waitForExist({ timeout: 30000 });
  await item.click();
  await browser.waitUntil(async () => browser.execute(
    (target: { selector: string; expectedBody: string }) => {
      const row = document.querySelector(target.selector);
      const editors = document.querySelectorAll('.cm-content[contenteditable="true"]');
      return row?.classList.contains('entry-selected') === true &&
        editors.length === 1 &&
        (editors[0]?.textContent ?? '').includes(target.expectedBody);
    }, { selector, expectedBody }),
    { timeout: 15000, timeoutMsg: 'Expected selected note ' + pageId + ' with its fixture body' }
  );
}

/** Revalidate the selected note and body in the same browser task as the input.
 * A wrong-page race must fail before mutating that page, not at the disk poll. */
export async function typeAtEnd(pageId: string, expectedBody: string, text: string): Promise<void> {
  await browser.execute((target: { selector: string; expectedBody: string; text: string }) => {
    const row = document.querySelector(target.selector);
    const editors = document.querySelectorAll<HTMLElement>('.cm-content[contenteditable="true"]');
    const content = editors[0];
    if (!row?.classList.contains('entry-selected') || editors.length !== 1 ||
        !content || !(content.textContent ?? '').includes(target.expectedBody)) {
      throw new Error('Refusing to edit: expected selected fixture note and body; actual editor: ' +
        (content?.textContent ?? '(none)').slice(0, 200));
    }
    content.focus();
    const range = document.createRange();
    range.selectNodeContents(content);
    range.collapse(false);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    if (!document.execCommand('insertText', false, target.text)) {
      throw new Error('Fixture input command was refused');
    }
  }, { selector: `[data-testid="${testIds.sidebar.noteItem(pageId)}"]`, expectedBody, text });
}

/** Recovery snapshot files the isolated app has written. */
export function recoveryFiles(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/recovery/i.test(full)) found.push(full);
    }
  };
  walk(`${HOME}/Library/Application Support/com.clutter.atomictest`);
  return found;
}

export const temporaryFiles = (root: string): string[] => fs.readdirSync(root).filter((name) => name.startsWith('.clutter-tmp.'));
