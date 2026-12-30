import { test, expect } from '@playwright/test';
import { openStory } from './storyHarness.mjs';

for (const theme of ['light', 'dark']) {
  for (const inPopover of [false, true]) {
    test('time input keeps native select-all and replacement · ' + theme + ' · popover ' + inPopover, async ({ page }) => {
      const story = inPopover ? 'components-schedule-picker--in-popover' : 'components-schedule-picker--with-time-and-repeat';
      expect(await openStory(page, story, { theme })).toEqual([]);
      if (inPopover) await page.getByRole('button', { name: 'Schedule', exact: true }).click();
      await page.getByRole('button', { name: /^Time 09:00/ }).click();
      const input = page.getByRole('textbox', { name: 'Time', exact: true });
      await expect(input).toBeFocused();
      const modifier = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control');
      await page.keyboard.press(modifier + '+A');
      await expect.poll(() => input.evaluate(node => [node.selectionStart, node.selectionEnd])).toEqual([0, 5]);
      // Actual browser default editing, without fill() or a scripted select().
      await page.keyboard.type('13:45');
      await expect(input).toHaveValue('13:45');
      await expect(input).toBeFocused();
      await expect(page.getByRole('menuitem', { name: '13:45', exact: true })).toHaveClass(/entry-selected/);
      await expect(page.getByRole('menu', { name: 'Time options' })).toBeVisible();
    });
  }

  test('matching times stay still when visible and reveal only to the nearest edge · ' + theme, async ({ page }) => {
    expect(await openStory(page, 'components-schedule-picker--with-time-and-repeat', { theme })).toEqual([]);
    await page.getByRole('button', { name: /^Time 09:00/ }).click();
    const input = page.getByRole('textbox', { name: 'Time', exact: true });
    const list = page.locator('.schedule-picker__time-options');
    await input.fill('09');
    // A visible row deliberately away from the centre catches unwanted recentering.
    const row = page.getByRole('menuitem', { name: '09:15', exact: true });
    const before = await row.evaluate(node => {
      const list = node.parentElement;
      list.scrollTop = node.offsetTop - list.clientHeight / 3;
      const bounds = list.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return { scrollTop: list.scrollTop, visible: rect.top >= bounds.top && rect.bottom <= bounds.bottom };
    });
    expect(before.visible).toBe(true);
    await page.keyboard.type(':1');
    await expect(row).toHaveClass(/entry-selected/);
    expect(await list.evaluate(node => node.scrollTop)).toBe(before.scrollTop);

    // Offscreen matches align to the nearest edge, never to the centre.
    for (const [text, time, edge] of [['23', '23:00', 'bottom'], ['00', '00:00', 'top']]) {
      await input.fill(text);
      const match = page.getByRole('menuitem', { name: time, exact: true });
      await expect(match).toHaveClass(/entry-selected/);
      await expect.poll(() => match.evaluate((node, edge) => {
        const list = node.parentElement;
        const viewportTop = list.getBoundingClientRect().top + list.clientTop;
        const rect = node.getBoundingClientRect();
        return Math.abs(edge === 'top' ? rect.top - viewportTop : rect.bottom - viewportTop - list.clientHeight);
      }, edge)).toBeLessThanOrEqual(1);
      await expect(input).toBeFocused();
    }
  });

  test('task schedule reveals on hover, stays open and keeps its due pill at rest · ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-task--completion-progress', { theme })).toEqual([]);
    const block = page.locator('.task-block[data-block-id="preview-task"]');
    const pill = block.locator('.schedule-pill');
    const trigger = pill.locator('.schedule-pill__trigger');
    await expect(trigger).toBeEnabled();
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await settled(page);
    await expect(pill).toHaveCSS('opacity', '0');
    await expect(trigger).toHaveCSS('width', '20px');
    await expect(trigger).toHaveCSS('height', '20px');
    await expect(trigger.locator('[data-icon="calendar"]')).toHaveCSS('width', '12px');
    await expect(trigger.locator('svg')).toHaveAttribute('width', '12');
    await block.getByRole('textbox', { name: 'Task title' }).hover();
    await expect(pill).toHaveCSS('opacity', '1');
    await trigger.hover();
    const fill = await pill.evaluate(node => {
      const reference = node.ownerDocument.createElement('span');
      reference.style.backgroundColor = 'var(--surface-hover)';
      node.append(reference);
      const colour = getComputedStyle(reference).backgroundColor;
      reference.remove();
      return colour;
    });
    await expect(trigger).toHaveClass(/button--filled/);
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Schedule task' });
    await expect(dialog).toBeVisible();
    await page.mouse.move(1, 1);
    await settled(page);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(pill).toHaveCSS('opacity', '1');
    await dialog.getByRole('button', { name: 'Today', exact: true }).click();
    await dialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await settled(page);
    await expect(trigger).toHaveText('Today');
    await expect(pill).toHaveCSS('opacity', '1');
    await expect(pill).toHaveCSS('background-color', fill);
    await expect(trigger).toHaveCSS('font-size', '12px');
    await expect(trigger).toHaveCSS('padding-inline-start', '4px');
    await expect(trigger).toHaveCSS('padding-inline-end', '4px');
    const details = block.locator('.editor-block__details');
    await expect(details).toHaveCSS('min-height', '20px');
    await expect(details).toHaveCSS('padding-bottom', '0px');
    await expect(details).toHaveCSS('align-items', 'center');
    await expect(details).toHaveCSS('justify-content', 'flex-start');
  });

  test('repeating task keeps its time and repeat marker in the filled wrapper · ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-task--repeating-schedule', { theme })).toEqual([]);
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await settled(page);
    const pill = page.locator('.task-block .schedule-pill');
    await expect(pill).toHaveCSS('opacity', '1');
    await expect(pill.getByRole('button', { name: /^Reschedule:/ })).toContainText('09:00');
    await expect(pill.getByRole('button', { name: 'Repeats', exact: true })).toHaveClass(/button--filled/);
    await expect(pill.locator('[data-icon="refresh"]')).toHaveCSS('width', '12px');
    await expect(pill).toHaveCSS('border-radius', '6px');
  });

  for (const hasContent of [false, true]) {
    test('task trailing action swaps on row hover without moving content · ' + theme + ' · content ' + hasContent, async ({ page }) => {
      const story = hasContent ? 'editor-task--open-with-content' : 'editor-task--open-without-content';
      expect(await openStory(page, story, { theme })).toEqual([]);
      const block = page.locator('.task-block[data-block-id="preview-task"]');
      const title = block.getByRole('textbox', { name: 'Task title' });
      const button = block.getByRole('button', { name: 'Open task page' });
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      await settled(page);
      await expect(button).toHaveCSS('opacity', hasContent ? '1' : '0');
      await expect(button).not.toHaveClass(/round-icon-button--foreground/);
      await expect(button.locator(hasContent ? '.note-card' : '[data-icon="arrowRight"]')).toHaveCount(1);
      await expect(button).toHaveCSS('height', '20px');
      await expect(button).toHaveCSS('width', '20px');
      if (hasContent) {
        await expect(button.locator('.note-card')).toHaveAttribute('viewBox', '0 0 17 20');
        await expect(button.locator('.note-card')).toHaveCSS('height', '20px');
        await expect(button.locator('.note-card rect')).toHaveCount(2);
      } else {
        await expect(button.locator('svg')).toHaveAttribute('width', '16');
        await expect(button.locator('svg')).toHaveAttribute('height', '16');
      }
      const paint = await button.evaluate(node => {
        const reference = node.ownerDocument.createElement('span');
        reference.className = 'button button--ghost';
        node.append(reference);
        const result = { rest: getComputedStyle(reference).backgroundColor, restGlyph: getComputedStyle(reference).color };
        reference.style.backgroundColor = 'var(--foreground-primary)';
        reference.style.color = 'var(--surface-primary)';
        result.revealed = getComputedStyle(reference).backgroundColor;
        result.glyph = getComputedStyle(reference).color;
        reference.remove();
        return result;
      });
      await expect(button).toHaveCSS('background-color', paint.rest);
      await expect(button).toHaveCSS('color', paint.restGlyph);
      const trailing = block.locator('.task-block__trailing');
      await expect(trailing).toHaveCSS('min-width', '24px');
      await expect(trailing).toHaveCSS('min-height', '24px');
      await expect(trailing).toHaveCSS('margin-inline-start', '72px');
      const before = await title.boundingBox();
      await title.hover();
      await expect(button).toHaveClass(/round-icon-button--foreground/);
      await expect(button).toHaveCSS('background-color', paint.revealed);
      await expect(button).toHaveCSS('color', paint.glyph);
      await expect(button.locator('[data-icon="arrowRight"]')).toHaveCount(1);
      await expect(button.locator('[data-icon="description"]')).toHaveCount(0);
      await expect(button.locator('.note-card')).toHaveCount(0);
      await expect(button).toHaveCSS('opacity', '0.75');
      expect(await title.boundingBox()).toEqual(before);
      await button.hover();
      await expect(button).toHaveCSS('opacity', '1');
      await page.mouse.move(1, 1);
      await expect(button).toHaveCSS('opacity', hasContent ? '1' : '0');
      await expect(button).toHaveCSS('background-color', paint.rest);
      await expect(button.locator(hasContent ? '.note-card' : '[data-icon="arrowRight"]')).toHaveCount(1);
      expect(await title.boundingBox()).toEqual(before);
      await title.focus();
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await expect(button).toHaveClass(/round-icon-button--foreground/);
      await expect(button.locator('[data-icon="arrowRight"]')).toHaveCount(1);
      await expect(button).toHaveCSS('opacity', '1');
      expect(await block.getByRole('button', { name: 'Open task page' }).count()).toBe(1);
    });
  }

  test('editor Task shares the external gutter and keeps checkbox interaction separate in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-task--wrapped', { theme })).toEqual([]);
    const block = page.locator('.task-block[data-block-id="preview-task"]');
    const title = block.getByRole('textbox', { name: 'Task title' });
    const handle = page.locator('.block-handle-layer [data-block-handle="preview-task"]');
    await expect(title).toBeVisible();
    await title.hover();
    await expect(handle).toHaveCSS('opacity', '1');
    expect(await block.locator('[data-block-handle]').count()).toBe(0);
    expect(await page.locator('.block-handle-layer [data-block-handle]').count()).toBe(1);
    const checkbox = block.getByRole('checkbox', { name: 'Task completion' });
    await expect(checkbox).toBeEnabled();
    const geometry = await block.evaluate(node => {
      const leading = node.querySelector('.task-block__leading').getBoundingClientRect();
      const content = node.querySelector('.inline-task-title').getBoundingClientRect();
      const trailing = node.querySelector('.task-block__trailing').getBoundingClientRect();
      const handle = node.parentElement.nextElementSibling.querySelector('[data-block-handle="preview-task"]').getBoundingClientRect();
      const title = node.querySelector('.inline-task-editor > h1[data-title]');
      const firstText = node.ownerDocument.createTreeWalker(title, NodeFilter.SHOW_TEXT).nextNode();
      const range = node.ownerDocument.createRange();
      range.setStart(firstText, 0);
      range.setEnd(firstText, 1);
      const text = range.getBoundingClientRect();
      return { height: node.getBoundingClientRect().height, leadingWidth: leading.width, leadingHeight: leading.height,
        leadingGap: content.left - leading.right, trailingGap: trailing.left - content.right,
        centre: leading.top + leading.height / 2, handleCentre: handle.top + handle.height / 2,
        textCentre: text.top + text.height / 2 };
    });
    expect(geometry.height).toBeGreaterThan(28);
    expect(geometry.leadingWidth).toBeCloseTo(24, 1);
    expect(geometry.leadingHeight).toBeCloseTo(24, 1);
    expect(geometry.leadingGap).toBeCloseTo(8, 1);
    expect(geometry.trailingGap).toBeCloseTo(72, 1);
    expect(geometry.handleCentre).toBeCloseTo(geometry.centre, 1);
    // Font range bounds may round differently from the 24px control band.
    expect(Math.abs(geometry.textCentre - geometry.centre)).toBeLessThanOrEqual(1.5);
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await expect(block).toHaveClass(/task-completed/);
    await expect(block).not.toHaveClass(/selected-body-block/);
    await expect(page.locator('output')).toHaveCount(0);
  });

  test('editor Paragraph uses one external handle for hover, selection and reorder in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-paragraph--reorderable', { theme })).toEqual([]);
    const editor = page.locator('.editor-surface > .ProseMirror');
    const block = editor.locator('[data-block-id="preview-paragraph"]');
    const next = editor.locator('[data-block-id="preview-next"]');
    const handle = page.locator('.block-handle-layer [data-block-handle="preview-paragraph"]');
    await page.mouse.move(800, 500);
    await expect(handle).toHaveCSS('opacity', '0');
    await block.hover();
    await expect(handle).toHaveCSS('opacity', '1');
    await handle.hover();
    await expect(handle).toHaveCSS('opacity', '1');
    await handle.click();
    await expect(block).toHaveClass(/selected-body-block/);
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    await expect(block).toHaveCSS('outline-style', 'none');
    expect(await editor.locator('[data-block-handle]').count()).toBe(0);

    const start = await handle.boundingBox();
    const destination = await next.boundingBox();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(destination.x + 20, destination.y + destination.height - 1, { steps: 8 });
    await expect(page.locator('.block-drag-ghost')).toBeVisible();
    await expect(page.locator('.block-drop-line')).toBeVisible();
    await page.mouse.up();
    await expect(editor.locator(':scope > p')).toHaveText(['Choose the fruit trees.', 'Plan the orchard.']);
    await expect(page.locator('.block-drag-ghost')).toHaveCount(0);
    await expect(page.locator('.block-drop-line')).toHaveCount(0);
  });

  test('Quote keyboard uses inline breaks, Paragraph exit and marker removal in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-quote--playground', { theme })).toEqual([]);
    const root = page.locator('[data-block-id="preview-quote"]');
    const editor = page.locator('.editor-surface > .ProseMirror');
    await root.locator('.editor-block__text').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('Keep the path clear.');
    await expect(root.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(1);
    await expect(editor.locator(':scope > blockquote')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(editor.locator(':scope > p')).toHaveCount(1);
    await expect(root).toContainText('Keep the path clear.');
    await root.locator('.editor-block__text').click();
    const mod = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control');
    await page.keyboard.press(mod + '+A');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace');
    await expect(root).toHaveJSProperty('tagName', 'P');
    await expect(root).toContainText('Keep the path clear.');
    await expect(root.locator('br:not(.ProseMirror-trailingBreak)')).toHaveCount(1);
    await expect(root.locator('.editor-block__leading')).toHaveCount(0);
  });

  test('Divider keeps its full frame selectable and reuses object keyboard/history in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-divider--playground', { theme })).toEqual([]);
    const root = page.locator('hr[data-block-id="preview-divider"]');
    const editor = page.locator('.editor-surface > .ProseMirror');
    const box = await root.boundingBox();
    expect(box.height).toBeCloseTo(28, 1);
    const line = await root.evaluate(node => {
      const style = getComputedStyle(node, '::before');
      return { height: style.height, inset: style.insetInlineStart, color: style.backgroundColor,
        mask: style.maskImage, repeat: style.maskRepeat };
    });
    expect(line).toMatchObject({ height: '8px', inset: '6px', repeat: 'no-repeat',
      color: theme === 'light' ? 'rgb(180, 180, 180)' : 'rgb(81, 81, 81)' });
    expect(line.mask).toContain('data:image/svg+xml');
    // Click both empty corners of the frame, away from its hand-drawn stroke.
    await root.click({ position: { x: 1, y: 1 } });
    await expect(root).toHaveClass(/ProseMirror-selectednode/);
    await expect(root).toHaveCSS('outline-style', 'none');
    await page.keyboard.press('Enter');
    await expect(editor.locator(':scope > p')).toHaveCount(3);
    await root.click({ position: { x: box.width - 1, y: box.height - 1 } });
    await expect(root).toHaveClass(/ProseMirror-selectednode/);
    await page.keyboard.press('Backspace');
    await expect(root).toHaveCount(0);
    const mod = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control');
    await page.keyboard.press(mod + '+Z');
    await expect(root).toHaveCount(1);
    await expect(editor.locator(':scope > p')).toHaveCount(3);
  });

  test('full comparison marquee starts in the padded story gutter and excludes preview captions in ' + theme, async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 1100 });
    expect(await openStory(page, 'editor-blocks--comparison', { theme })).toEqual([]);
    const canvas = page.locator('section[data-block-selection-canvas]');
    await expect(canvas).toHaveCount(1);
    await expect(canvas.locator('[data-block-selection-canvas]')).toHaveCount(0);
    const caption = await canvas.locator('p[data-editor-ui]').first().boundingBox();
    await page.mouse.move(caption.x + 2, caption.y + caption.height / 2);
    await page.mouse.down();
    await page.mouse.move(caption.x + 100, caption.y + caption.height / 2, { steps: 5 });
    await expect(page.locator('.body-marquee')).toHaveCount(0);
    await page.mouse.up();
    const frame = await canvas.boundingBox();
    const first = await canvas.locator('[data-block-id="preview-intro"]').boundingBox();
    const last = await canvas.locator('[data-block-id="preview-outro"]').boundingBox();
    const originX = frame.x + 8;
    expect(originX).toBeLessThan(first.x);
    await page.mouse.move(originX, first.y + 2);
    await page.mouse.down();
    await page.mouse.move(first.x + 80, last.y + last.height - 1, { steps: 12 });
    await expect(page.locator('.body-marquee')).toBeVisible();
    await expect(canvas.locator('.editor-surface > .ProseMirror > .selected-body-block')).toHaveCount(14);
    await expect(canvas.locator('.block-handle-layer [aria-pressed="true"]')).toHaveCount(14);
    await page.mouse.up();
    await expect(page.locator('.body-marquee')).toHaveCount(0);
    await expect(canvas.locator('.editor-surface > .ProseMirror > .selected-body-block')).toHaveCount(14);
  });

  test('editor marquee shares collection paint without changing editor selection ownership in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'editor-paragraph--reorderable', { theme })).toEqual([]);
    const canvas = await page.locator('[data-block-selection-canvas]').boundingBox();
    const block = await page.locator('[data-block-id="preview-paragraph"]').boundingBox();
    await page.mouse.move(canvas.x + canvas.width - 2, canvas.y + canvas.height - 2);
    await page.mouse.down();
    await page.mouse.move(block.x + 2, block.y + 2, { steps: 8 });
    await expect(page.locator('.body-marquee')).toBeVisible();
    const paint = await page.locator('.body-marquee').evaluate(node => {
      const reference = node.ownerDocument.createElement('div');
      reference.className = 'collection-marquee';
      node.ownerDocument.body.append(reference);
      const values = element => {
        const s = getComputedStyle(element);
        return { fill: s.backgroundColor, border: s.borderColor, borderWidth: s.borderWidth,
          radius: s.borderRadius, zIndex: s.zIndex, pointerEvents: s.pointerEvents };
      };
      const result = { editor: values(node), collection: values(reference) };
      reference.remove();
      return result;
    });
    expect(paint.editor).toEqual(paint.collection);
    expect(paint.editor.radius).toBe('4px');
    expect(paint.editor.borderWidth).toBe('1px');
    expect(paint.editor.zIndex).toBe('999');
    await expect(page.locator('.selected-body-block')).not.toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.body-marquee')).toHaveCount(0);
  });
}

// A "stays visible" assertion made while a 150ms fade is still starting passes by accident, so wait for every
// running transition to finish before asserting that something did NOT change.
const settled = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))));

for (const theme of ['light', 'dark']) {
  test('foreground round control keeps inverse fill and reveals full opacity in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'components-button--foreground-round-icon', { theme })).toEqual([]);
    const button = page.getByRole('button', { name: 'Open task', exact: true });
    await page.mouse.move(0, 0);
    await settled(page);
    await expect(button).toHaveCSS('opacity', '0.75');
    const paint = await button.evaluate(node => {
      const reference = node.ownerDocument.createElement('span');
      reference.style.backgroundColor = 'var(--foreground-primary)';
      reference.style.color = 'var(--surface-primary)';
      node.append(reference);
      const expected = getComputedStyle(reference);
      const actual = getComputedStyle(node);
      const result = { background: actual.backgroundColor, foreground: actual.color,
        expectedBackground: expected.backgroundColor, expectedForeground: expected.color };
      reference.remove();
      return result;
    });
    expect(paint.background).toBe(paint.expectedBackground);
    expect(paint.foreground).toBe(paint.expectedForeground);
    await expect(button).toHaveCSS('height', '24px');
    await expect(button).toHaveCSS('width', '24px');
    await button.hover();
    await settled(page);
    await expect(button).toHaveCSS('opacity', '1');
    await expect(button).toHaveCSS('background-color', paint.background);
    await page.mouse.move(0, 0);
    await settled(page);
    await expect(button).toHaveCSS('opacity', '0.75');
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expect(button).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: 'Unavailable task' })).toHaveCSS('opacity', '0.5');
  });
}

for (const theme of ['light', 'dark']) {
  test('header geometry aligns tabs, breadcrumb and fixed controls in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'components-windowtabs--header-geometry', { theme })).toEqual([]);
    const workspace = page.locator('.workspace');
    const showTabs = page.getByRole('checkbox', { name: 'Show window tabs' });
    const toggle = page.getByRole('button', { name: 'Toggle sidebar' });
    const measure = () => workspace.evaluate(node => {
      const origin = node.getBoundingClientRect();
      const box = selector => {
        const el = node.querySelector(selector), bounds = el.getBoundingClientRect(), style = getComputedStyle(el);
        return { top: bounds.top - origin.top, left: bounds.left - origin.left, height: bounds.height,
          centre: bounds.top + bounds.height / 2 - origin.top,
          paddingStart: style.paddingInlineStart, paddingEnd: style.paddingInlineEnd, radius: style.borderRadius };
      };
      return { toggle: box('.sidebar-toggle'), controls: box('.sidebar__controls .button'),
        tab: box('.window-tab__pane'), breadcrumb: box('.page-breadcrumb'),
        topbar: box('.page-topbar'), page: box('.page'), strip: box('.window-tabs'), bar: box('.window-tabs-bar') };
    });
    await settled(page);
    const hidden = await measure();
    expect(hidden.toggle.top).toBe(12);
    expect(hidden.controls.top).toBe(12);
    expect(hidden.toggle.centre).toBe(26);
    expect(hidden.breadcrumb.centre).toBe(26);
    expect(hidden.page.top).toBe(6);
    expect(hidden.bar.height).toBe(0);
    expect(hidden.topbar.height).toBe(40);
    expect(hidden.topbar.paddingStart).toBe('6px');
    expect(hidden.topbar.paddingEnd).toBe('6px');
    expect(hidden.breadcrumb).toMatchObject({ height: 28, paddingStart: '6px', paddingEnd: '6px', radius: '10px' });
    await showTabs.check();
    await settled(page);
    const shown = await measure();
    expect(shown.toggle).toEqual(hidden.toggle);
    expect(shown.controls).toEqual(hidden.controls);
    expect(shown.tab).toMatchObject({ top: 12, height: 28, centre: 26, paddingStart: '6px', paddingEnd: '6px', radius: '10px' });
    expect(shown.strip.height).toBe(40);
    expect(shown.bar.height).toBe(40);
    expect(shown.page.top).toBe(52);
    expect(hidden.page.height - shown.page.height).toBe(46);
    expect(shown.tab.top).toBe(shown.page.top - shown.tab.top - shown.tab.height);
    await toggle.click();
    await settled(page);
    const bounds = await workspace.boundingBox();
    await page.mouse.move(bounds.x + 2, bounds.y + 100);
    await expect(workspace).toHaveAttribute('data-sidebar-floating', '');
    await settled(page);
    const collapsed = await measure();
    const floatingToggle = { ...hidden.toggle, top: hidden.toggle.top + 6,
      left: hidden.toggle.left + 6, centre: hidden.toggle.centre + 6 };
    expect(collapsed.toggle).toEqual(floatingToggle);
    expect(collapsed.tab.centre).toBe(26);
    const tabLeft = collapsed.tab.left;
    await showTabs.uncheck();
    await settled(page);
    const collapsedHidden = await measure();
    expect(collapsedHidden.toggle).toEqual(floatingToggle);
    expect(collapsedHidden.breadcrumb.centre).toBe(26);
    await showTabs.check();
    await settled(page);
    expect((await measure()).tab.left).toBe(tabLeft);
  });

  test('leading tab button keeps the icon slot centre on hover in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'components-windowtabs--variants', { theme })).toEqual([]);
    // The existing second example uses the same leading-dismiss placement as WorkspaceTabs.
    const tab = page.locator('.window-tabs').nth(1).getByRole('button', { name: 'Apple pie recipes', exact: true });
    await tab.scrollIntoViewIfNeeded();
    await settled(page);
    const leading = tab.locator('.entry__leading');
    const before = await leading.boundingBox();
    const icon = await leading.locator(':scope > :first-child').boundingBox();
    await tab.hover();
    await settled(page);
    const close = tab.locator('..').getByRole('button', { name: 'Close Apple pie recipes', exact: true });
    await expect(close).toHaveCSS('opacity', '1');
    await expect(close).toHaveCSS('padding', '0px');
    const after = await leading.boundingBox(), button = await close.boundingBox();
    expect(after).toEqual(before);
    expect(button.width).toBe(20);
    expect(button.height).toBe(20);
    expect(button.x + button.width / 2).toBe(icon.x + icon.width / 2);
    expect(button.y + button.height / 2).toBe(icon.y + icon.height / 2);
    expect(await tab.evaluate(node => getComputedStyle(node).paddingInlineStart)).toBe('6px');
    expect(await tab.evaluate(node => node.getBoundingClientRect().height)).toBe(28);
  });
}

for (const theme of ['light', 'dark']) {
  test('rounded document clips the opaque child at the side-cover seam in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'components-page--rounded-document-clips-opaque-children', { theme })).toEqual([]);
    await settled(page);
    const documentSurface = page.locator('.page__document');
    const content = page.getByTestId('opaque-scroll-content');
    await expect(documentSurface).toHaveCSS('overflow', 'clip');
    const seamIsCover = () => documentSurface.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      return Boolean(document.elementFromPoint(bounds.right - 1, bounds.bottom - 2)?.closest('.page-cover'));
    });
    expect(await seamIsCover()).toBe(true);
    await content.evaluate(node => { node.scrollTop = 120; });
    await expect.poll(() => content.evaluate(node => node.scrollTop)).toBe(120);
    expect(await documentSurface.evaluate(node => node.scrollTop)).toBe(0);
    expect(await seamIsCover()).toBe(true);
  });
}

// Behaviour that needs a real pointer or real hit-testing (CSS :hover), which story play functions cannot
// produce with synthetic events.

test('Entry caret appears on row hover, toggles without activating the row, and hides again', async ({ page }) => {
  expect(await openStory(page, 'components-entry--caret-toggle-is-not-row-activation')).toEqual([]);
  const row = page.locator('.entry', { hasText: 'Projects' });
  const caret = row.locator('.tree-entry-leading__caret');
  await page.mouse.move(800, 500);
  await expect(caret).toHaveCSS('opacity', '0');
  await expect(caret).toHaveCSS('pointer-events', 'none');
  await row.hover();
  await expect(caret).toHaveCSS('opacity', '1');
  // The row is itself role=button and takes its name from its content, so scope to the caret control.
  await caret.getByRole('button', { name: 'Expand folder' }).click();
  await expect(caret.getByRole('button', { name: 'Collapse folder' })).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.move(800, 500);
  await expect(caret).toHaveCSS('opacity', '0');
});

test('Pill dismiss control exists only while the pill is hovered', async ({ page }) => {
  expect(await openStory(page, 'components-pill--activation')).toEqual([]);
  const pill = page.getByRole('button', { name: 'Project' });
  const remove = page.getByLabel('Remove tag');
  await page.mouse.move(800, 500);
  await expect(remove).toBeHidden();
  await pill.hover();
  await expect(remove).toBeVisible();
});

// Contract: an overflow trigger that lives in a hover-revealed slot stays visible for as long as its menu is
// open, even with the pointer elsewhere, and returns to its resting state when the menu closes.
test('Entry action trigger stays visible while its menu is open and hides again after closing', async ({ page }) => {
  expect(await openStory(page, 'components-entry--hosted-menu-trigger')).toEqual([]);
  const row = page.locator('.entry', { hasText: 'Project plan' });
  const trigger = row.getByRole('button', { name: 'More actions' });
  const actions = row.locator('.entry__actions');
  await page.mouse.move(800, 500);
  await expect(actions).toHaveCSS('opacity', '0');
  await row.hover();
  await expect(actions).toHaveCSS('opacity', '1');
  await trigger.click();
  await expect(page.getByRole('menu', { name: 'Row actions' })).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  // Pointer away from the row while the menu is open (the overlay backdrop sits over the page).
  await page.mouse.move(800, 500);
  await settled(page);
  await expect(actions).toHaveCSS('opacity', '1');
  await expect(trigger).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.mouse.move(800, 520);
  await expect(actions).toHaveCSS('opacity', '0');
});

test('Entry action trigger is revealed by keyboard focus without a pointer', async ({ page }) => {
  expect(await openStory(page, 'components-entry--hosted-menu-trigger')).toEqual([]);
  const row = page.locator('.entry', { hasText: 'Project plan' });
  await page.mouse.move(800, 500);
  await page.keyboard.press('Tab'); // the row
  await page.keyboard.press('Tab'); // its actions trigger
  await expect(row.getByRole('button', { name: 'More actions' })).toBeFocused();
  await expect(row.locator('.entry__actions')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Tab');
  await page.mouse.move(800, 520);
  await expect(row.locator('.entry__actions')).toHaveCSS('opacity', '0');
});

// Contract: an expanded popup trigger keeps its hover treatment for as long as its popup is open, with the
// pointer anywhere, and gives it up again on close.
for (const { id, name, trigger } of [
  { id: 'components-overflowmenu--panel', name: 'ghost overflow button', trigger: (page) => page.getByRole('button', { name: 'More actions' }) },
  { id: 'components-page--breadcrumb-menu', name: 'page breadcrumb', trigger: (page) => page.getByRole('button', { name: /Weeknight pasta/ }) },
]) {
  test(`expanded ${name} keeps its hover treatment while the menu is open`, async ({ page }) => {
    expect(await openStory(page, id)).toEqual([]);
    const button = trigger(page);
    const paint = () => button.evaluate((node) => getComputedStyle(node).backgroundColor);
    // A story's play function may leave focus on the trigger; rest means pointer away AND unfocused.
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.move(800, 500);
    await settled(page);
    const resting = await paint();
    await button.hover();
    await settled(page);
    const hovered = await paint();
    expect(hovered, 'the hover treatment must differ from rest for this check to mean anything').not.toBe(resting);
    await button.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.mouse.move(800, 500);
    await settled(page);
    expect(await paint()).toBe(hovered);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.mouse.move(800, 520);
    await settled(page);
    expect(await paint()).toBe(resting);
  });
}

// Fixed-white cover actions stay visible and retain the existing picker handoff.
for (const theme of ['light', 'dark']) {
  test('Cover actions stay white and visible through picker handoff in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'features-page-cover--with-cover', { theme })).toEqual([]);
    const controls = page.locator('.page-cover__controls');
    const trigger = page.getByRole('button', { name: 'Cover actions' });
    await page.mouse.move(850, 560);
    await settled(page);
    await expect(controls).toHaveCSS('opacity', '1');
    await expect(trigger).toHaveCSS('width', '24px');
    await expect(trigger).toHaveCSS('height', '24px');
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(trigger).toHaveCSS('color', 'rgb(30, 30, 30)');
    await trigger.hover();
    await settled(page);
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await trigger.click();
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.getByRole('menuitem', { name: 'Change cover image' }).click();
    await expect(page.getByRole('dialog', { name: 'Cover image' })).toBeVisible();
    await page.mouse.move(850, 560);
    await settled(page);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(controls).toHaveCSS('opacity', '1');
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Cover image' })).toBeHidden();
    await expect(page.getByRole('menu', { name: 'Cover actions' })).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu', { name: 'Cover actions' })).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
  });
  test('Cover actions retain their edge on a white cover in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'features-page-cover--white-cover-actions', { theme })).toEqual([]);
    const trigger = page.getByRole('button', { name: 'Cover actions' });
    await page.mouse.move(850, 560);
    await settled(page);
    const cover = await page.locator('.page-cover').boundingBox();
    const bounds = await trigger.boundingBox();
    expect(bounds.width).toBe(24);
    expect(bounds.height).toBe(24);
    expect(bounds.y - cover.y).toBeCloseTo(8);
    expect(cover.x + cover.width - bounds.x - bounds.width).toBeCloseTo(8);
    await expect(trigger).toHaveCSS('border-radius', '50%');
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await trigger.evaluate(node => getComputedStyle(node).boxShadow)).toContain('207, 207, 207');
    await trigger.hover();
    await settled(page);
    await expect(trigger).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    expect(await trigger.evaluate(node => getComputedStyle(node).boxShadow)).toContain('180, 180, 180');
    await trigger.click();
    await expect(page.getByRole('menu', { name: 'Cover actions' })).toBeVisible();
    await page.mouse.click(850, 560);
    await expect(page.getByRole('menu', { name: 'Cover actions' })).toBeHidden();
  });
}

test('Title section actions stay expanded and visible while the cover picker is open', async ({ page }) => {
  expect(await openStory(page, 'features-page-cover--without-cover')).toEqual([]);
  const trigger = page.getByRole('button', { name: 'Title section actions' });
  await page.locator('.page-title-section').hover();
  await trigger.click();
  await page.getByRole('menuitem', { name: 'Cover image', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Cover image' })).toBeVisible();
  await page.mouse.move(850, 560);
  await settled(page);
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(trigger).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Cover image' })).toBeHidden();
  await expect(page.getByRole('menu', { name: 'Title section actions' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: 'Title section actions' })).toBeHidden();
  await expect(trigger).toBeFocused();
});

// Contract: a modal surface contains Tab. The icon picker is a picker, so Tab and Shift+Tab wrap inside it
// instead of leaving to the page behind it.
test('Icon picker contains Tab in both directions', async ({ page }) => {
  expect(await openStory(page, 'components-icon-picker--picker-emoji-and-image')).toEqual([]);
  const inPicker = () => page.evaluate(() => Boolean(document.activeElement?.closest('.icon-picker')));
  await expect(page.getByRole('dialog', { name: 'Choose icon' })).toBeVisible();
  for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab']) {
    await page.keyboard.press(key);
    expect(await inPicker(), `focus left the picker after ${key}`).toBe(true);
  }
});


for (const theme of ['light', 'dark']) {
  test('task sidebar keeps due labels visible and checkbox activation separate in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'features-tasks-sidebar--ready', { theme })).toEqual([]);
    const row = page.locator('[data-task-section="focus"] [data-task-id="sample-proposal"]');
    const checkbox = row.getByRole('checkbox');
    const opener = row;
    await expect(opener).toHaveClass(/entry-interactive/);
    await expect(row.locator('.entry__leading > .checkbox')).toHaveCount(1);
    const due = row.locator('.sidebar-task-entry__due-date');
    const before = await due.boundingBox();
    await opener.hover(); await settled(page);
    await expect(due).toBeVisible();
    expect(await due.boundingBox()).toEqual(before);
    expect(await due.locator('..').evaluate(node => getComputedStyle(node).opacity)).toBe('1');
    // The entire row, including the checkbox slot, paints one hover surface.
    await checkbox.hover(); await settled(page);
    expect(await row.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    const checkBounds = await checkbox.boundingBox(), openBounds = await opener.boundingBox();
    expect(checkBounds.x).toBeGreaterThanOrEqual(openBounds.x);
    expect(checkBounds.x + checkBounds.width).toBeLessThanOrEqual(openBounds.x + openBounds.width);
    expect(checkBounds.y).toBeGreaterThanOrEqual(openBounds.y);
    expect(checkBounds.y + checkBounds.height).toBeLessThanOrEqual(openBounds.y + openBounds.height);
    expect(openBounds.height).toBe(30); // Entry's existing --height-lg token.
    await checkbox.click();
    await expect(row).toHaveCount(0);
    await expect(page.getByText('Opened task: sample-review')).toBeVisible();
  });
  test('note completion uses caption-sized filled progress and stays visible on hover in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'features-tasks-sidebar--ready', { theme })).toEqual([]);
    const note = page.locator('[data-note-id="sample-note"]');
    const progress = note.getByRole('progressbar');
    await expect(note.locator('.tree-entry-leading__caret')).toHaveCount(0);
    await expect(progress).toHaveText('3/5'); // The story completes one task.
    await expect(progress).toHaveCSS('font-size', '12px');
    await expect(progress).toHaveCSS('line-height', '16px');
    await expect(progress).toHaveCSS('gap', '4px');
    await expect(progress.locator('svg')).toHaveCSS('width', '14px');
    await expect(progress.locator('svg')).toHaveCSS('height', '14px');
    await expect(progress.locator('path.progress__value')).toHaveCount(1);
    const bounds = await progress.boundingBox();
    await note.hover(); await settled(page);
    await expect(progress).toBeVisible();
    await expect(progress.locator('..')).toHaveCSS('opacity', '1');
    expect(await progress.boundingBox()).toEqual(bounds);
    await expect(note.locator('.entry__leading > .app-icon')).toHaveCSS('opacity', '1');
  });
}

for (const theme of ['light', 'dark']) {
  test('floating sidebar docks in place without leaving the viewport in ' + theme, async ({ page }) => {
    expect(await openStory(page, 'components-windowtabs--header-geometry', { theme })).toEqual([]);
    const panel = page.locator('.workspace__sidebar-slot > .sidebar');
    const workspace = page.locator('.workspace');
    const toggle = panel.getByRole('button', { name: 'Toggle sidebar' });
    await toggle.click();
    await page.mouse.move(600, 200);
    await settled(page);
    const origin = await workspace.boundingBox();
    await page.mouse.move(origin.x + 2, origin.y + 100);
    await expect(workspace).toHaveAttribute('data-sidebar-floating', '');
    await settled(page);
    await panel.evaluate(node => {
      window.__floatingPanel = node;
      window.__pinFrames = [];
      const start = performance.now();
      const sample = () => {
        const rect = node.getBoundingClientRect(), root = node.closest('.workspace').getBoundingClientRect();
        window.__pinFrames.push({ left: rect.left - root.left, width: rect.width,
          position: getComputedStyle(node).position, connected: node.isConnected });
        if (performance.now() - start < 700) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await toggle.click();
    await expect(workspace).toHaveAttribute('data-sidebar-collapsed', 'false');
    await settled(page);
    await page.waitForTimeout(750);
    const frames = await page.evaluate(() => window.__pinFrames);
    expect(frames.length).toBeGreaterThan(5);
    for (const frame of frames) {
      expect(frame.connected).toBe(true);
      expect(frame.position).toBe('absolute');
      expect(frame.width).toBeGreaterThanOrEqual(279);
      expect(frame.left).toBeGreaterThanOrEqual(-0.5);
      expect(frame.left).toBeLessThanOrEqual(5.5);
    }
    expect(await panel.evaluate(node => node === window.__floatingPanel)).toBe(true);
    await page.mouse.move(600, 200);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect((await panel.boundingBox()).x - origin.x).toBeCloseTo(0);
  });
}
