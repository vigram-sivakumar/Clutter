import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (path: string) => strip(readFileSync(join(src, path), 'utf8'));

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.(css|ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.[^.]+$/.test(entry.name)) yield path;
  }
}

function* cssRules(path: string): Generator<{ selectors: string; declarations: string }> {
  for (const [, selectors, declarations] of read(path).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selectors === undefined || declarations === undefined) {
      throw new Error('Missing CSS rule capture in ' + path);
    }
    yield { selectors, declarations };
  }
}

function fontSizes(path: string, selector: string): string[] {
  const result: string[] = [];
  for (const { selectors, declarations } of cssRules(path)) {
    if (!selectors.split(',').some((item) => item.trim() === selector)) continue;
    for (const [, value] of declarations.matchAll(/(?:^|;)\s*font-size\s*:\s*([^;]+);/g)) {
      if (value === undefined) throw new Error('Missing font-size capture in ' + path);
      result.push(value.trim());
    }
  }
  return result;
}

describe('application typography usage contract', () => {
  it('defines exactly four contextual UI sizes, with no retired shared size tokens', () => {
    const tokens = read('design-system/tokens.css');
    expect(Object.fromEntries([...tokens.matchAll(/--text-ui-([a-z-]+):\s*(\d+)px;/g)].map(([, name, size]) => [name, Number(size)]))).toEqual({
      title: 20,
      body: 13,
      control: 13,
      caption: 12,
    });
    const retired = /--text-(?:label(?:-small)?|body-small|caption)(?![\w-])/;
    expect(tokens).not.toMatch(retired);
    const remaining: string[] = [];
    for (const path of sourceFiles(src)) {
      const content = strip(readFileSync(path, 'utf8'));
      if (retired.test(content)) remaining.push(relative(src, path));
    }
    expect(remaining).toEqual([]);
  });

  it('keeps primary entries and input text distinct from compact controls', () => {
    expect(fontSizes('components/entry/Entry.css', '.entry')).toEqual(['var(--text-ui-body)']);
    expect(fontSizes('components/entry/Entry.css', '.entry__meta')).toEqual(['var(--text-ui-caption)']);
    expect(fontSizes('components/input/Input.css', '.input')).toEqual(['var(--text-ui-body)']);
    expect(fontSizes('components/button/Button.css', '.button')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('components/tabs/Tabs.css', '.tab')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('components/menu/MenuItem.css', '.entry.menu__item')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('components/picker-list/PickerList.css', '.entry.picker-list__item')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('components/picker-list/PickerList.css', '.entry.picker-list__create-row')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('features/markdown/editor/codemirror/completion-popup/completionRow.css', '.completion-row')).toEqual(['var(--text-ui-control)']);
  });

  it('owns both pill typography and height in exactly two variants, including during editing', () => {
    const path = 'components/property-list/Pill.css';
    expect(fontSizes(path, '.pill')).toEqual(['var(--text-ui-body)']);
    expect(fontSizes(path, '.pill.pill--small')).toEqual(['var(--text-ui-caption)']);
    expect(fontSizes(path, '.pill.pill--editing')).toEqual([]);
    const rules = [...cssRules(path)];
    const declarations = (selector: string) => rules.find((rule) => rule.selectors.trim() === selector)?.declarations;
    expect(declarations('.pill')).toContain('--pill-height: 22px;');
    expect(declarations('.pill')).toContain('height: var(--pill-height);');
    expect(declarations('.pill')).toContain('line-height: var(--lh-ui-body);');
    expect(declarations('.pill')).toContain('padding-inline: 6px;');
    expect(declarations('.pill.pill--small')).toContain('--pill-height: 20px;');
    expect(declarations('.pill.pill--small')).toContain('line-height: var(--lh-ui-caption);');
    expect(declarations('.pill.pill--editing')).not.toMatch(/(?:^|;)\s*(?:font-size|line-height|height|--pill-height):/);
    expect(declarations('.pill--editing .input__field')).toContain('font: inherit;');
    expect(declarations('.pill--editing .input__field')).toContain('line-height: var(--pill-height);');
    expect(read('components/property-list/PillValueEditor.tsx')).toContain('pill pill--editing');
    expect(fontSizes('features/collection/components/entry/CollectionEntryProperties.css', '.collection-entry-properties')).toEqual(['var(--text-ui-caption)']);
    for (const host of [
      'features/collection/components/entry/CollectionEntryProperties.css',
      'components/entry/SearchEntry.css',
      'components/picker-list/PickerList.css',
      'components/menu/MenuItem.css',
    ]) {
      for (const rule of cssRules(host)) {
        expect(rule.selectors, host).not.toMatch(/\.pill(?:[\s.,:#\[>+~]|--|$)/);
      }
    }
    const remaining: string[] = [];
    for (const file of sourceFiles(src)) {
      if (/--pill-text-(?:size|line-height)\b/.test(strip(readFileSync(file, 'utf8')))) remaining.push(relative(src, file));
    }
    expect(remaining).toEqual([]);
  });

  it('uses the same title, supporting text and action hierarchy in feedback surfaces', () => {
    expect(fontSizes('components/confirmation/Confirmation.css', '.confirmation__header')).toEqual(['var(--text-ui-body)']);
    expect(fontSizes('components/confirmation/Confirmation.css', '.confirmation__body')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('components/missing-space-dialog/MissingSpaceDialog.css', '.confirmation__body')).toEqual([]);
    expect(fontSizes('components/missing-space-dialog/MissingSpaceDialog.css', '.confirmation.missing-space .confirmation__body')).toEqual([]);
    expect(fontSizes('components/missing-space-dialog/MissingSpaceDialog.css', '.missing-space__error')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('app/layouts/app-layout/status/RecoveryDialog.css', '.recovery-dialog__intro')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('app/layouts/app-layout/status/RecoveryDialog.css', '.recovery-dialog__count')).toEqual(['var(--text-ui-caption)']);
    expect(fontSizes('app/layouts/page/topbar/SaveFailureNotice.css', '.save-failure-notice')).toEqual(['var(--text-ui-caption)']);
    expect(fontSizes('components/date-picker/DatePicker.css', '.entry.date-picker__clear')).toEqual(['var(--text-ui-control)']);
    expect(fontSizes('features/collection/components/empty/CollectionEmptyState.css', '.collection-empty-state')).toEqual(['var(--text-ui-caption)']);
    expect(fontSizes('features/settings/settings-page/SettingsPage.css', '.settings-page__title')).toEqual(['var(--text-ui-title)']);
  });

  it('keeps canonical document and graphical metrics independent of UI body changes', () => {
    const tokens = read('design-system/tokens.css');
    for (const [name, size] of Object.entries({
      'text-md-title': 32, 'text-md-heading-1': 26, 'text-md-heading-2': 22,
      'text-md-heading-3': 20, 'text-md-heading-4': 18, 'text-md-heading-5': 16,
      'text-md-heading-6': 14, 'text-md-body': 15,
      'icon-emoji-inline': 14,
    })) {
      expect(tokens).toContain(`--${name}: ${size}px;`);
    }
    expect(read('app/layouts/page/header/Page.Title.css')).toContain('font-size: var(--text-md-title)');
    expect(read('features/markdown/editor/MarkdownEditor.css')).toContain('font-size: var(--text-md-body)');
    expect(fontSizes('features/markdown/editor/codemirror/completion-popup/completionRow.css', '.completion-row__emoji')).toEqual(['var(--icon-emoji-inline)']);
  });
});

describe('canonical typography token contract', () => {
  it('defines exactly twelve font-size roles with approved document line heights and tracking', () => {
    const tokens = read('design-system/tokens.css');
    const sizes = Object.fromEntries([...tokens.matchAll(/--text-(md-(?:title|heading-[1-6]|body)|ui-(?:title|body|control|caption)):\s*(\d+)px;/g)].map(([, name, size]) => [name, Number(size)]));
    expect(Object.keys(sizes)).toHaveLength(12);
    expect([...tokens.matchAll(/--text-[\w-]+\s*:/g)]).toHaveLength(12);
    expect(Object.fromEntries([...tokens.matchAll(/--lh-md-(title|heading-[1-6]|body):\s*(\d+)px;/g)].map(([, name, value]) => [name, Number(value)]))).toEqual({
      title: 40, 'heading-1': 32, 'heading-2': 28, 'heading-3': 28,
      'heading-4': 24, 'heading-5': 24, 'heading-6': 24, body: 24,
    });
    expect(Object.fromEntries([...tokens.matchAll(/--ls-md-(title|heading-[1-6]|body):\s*([^;]+);/g)].map(([, name, value]) => [name, value?.trim()]))).toEqual({
      title: '-0.02em', 'heading-1': '-0.015em', 'heading-2': '-0.01em',
      'heading-3': '-0.005em', 'heading-4': '0', 'heading-5': '0',
      'heading-6': '0', body: '0',
    });
  });
});

describe('application line-height roles', () => {
  it('defines four semantic UI line heights without changing document geometry', () => {
    const tokens = read('design-system/tokens.css');
    expect(Object.fromEntries([...tokens.matchAll(/--lh-ui-([a-z-]+):\s*(\d+)px;/g)].map(([, name, height]) => [name, Number(height)]))).toEqual({
      title: 28, body: 20, control: 20, caption: 16,
    });
    expect(tokens).toContain('--ls-ui: 0;');
    expect(tokens).toContain('--lh-md-body: 24px;');
  });

  it('assigns role line heights in shared entries and controls without resizing their boxes', () => {
    const rules: readonly (readonly [path: string, selector: string, role: string])[] = [
      ['components/entry/Entry.css', '.entry', 'body'],
      ['components/entry/Entry.css', '.entry__meta', 'caption'],
      ['app/layouts/sidebar/section/Section.Header.css', '.section-header', 'caption'],
      ['components/button/Button.css', '.button', 'control'],
      ['components/input/Input.css', '.input', 'body'],
      ['components/tabs/Tabs.css', '.tab', 'control'],
      ['components/menu/MenuItem.css', '.entry.menu__item', 'control'],
      ['components/menu/MenuGroupTitle.css', '.menu__group-title', 'caption'],
      ['components/entry/EmptyEntry.css', '.empty-entry', 'caption'],
      ['components/entry/SearchEntry.css', '.search-entry__excerpt', 'caption'],
      ['components/picker-list/PickerList.css', '.entry.picker-list__item', 'control'],
      ['components/property-list/PropertyList.css', '.property-list', 'body'],
      ['features/markdown/editor/codemirror/completion-popup/completionRow.css', '.completion-row', 'control'],
      ['features/settings/settings-page/SettingsPage.css', '.settings-page__title', 'title'],
    ];
    for (const [path, selector, role] of rules) {
      const matching = [...cssRules(path)].filter(({ selectors }) => selectors.split(',').some((item) => item.trim() === selector));
      expect(matching.some(({ declarations }) => declarations.includes(`line-height: var(--lh-ui-${role});`)), path + ' ' + selector).toBe(true);
    }
    expect(read('components/entry/Entry.css')).toContain('height: var(--height-lg);');
    expect(read('components/tabs/Tabs.css')).toContain('height: var(--height-lg);');
    expect(read('components/input/Input.css')).toContain('min-height: var(--height-lg);');
    expect(read('components/property-list/PropertyList.css')).toContain('--height-lg: 32px;');
    expect(read('components/property-list/Pill.css')).toContain('line-height: var(--lh-ui-body);');
    expect(read('components/property-list/Pill.css')).toContain('line-height: var(--pill-height);');
    expect(read('components/picker-list/PickerList.css')).toContain('--picker-list-asset-height: 44px;');
    expect(read('features/markdown/editor/codemirror/completion-popup/completionRow.css')).toContain('height: var(--lh-ui-control);');
  });

  it('uses paired UI roles in shell, recovery, cover picker and shortcut surfaces', () => {
    for (const path of ["app/StartupFrame.css","app/dev-lab/DevLab.css","app/layouts/app-layout/status/RecoveryDialog.css","app/layouts/page/PageBanner.css","app/layouts/page/breadcrumb/Breadcrumb.css","app/layouts/page/cover/image-picker/ImagePicker.Asset.css","app/layouts/page/cover/image-picker/ImagePicker.Link.css","app/layouts/page/cover/image-picker/ImagePicker.Unsplash.css","app/layouts/page/cover/image-picker/ImagePicker.css","app/layouts/page/header/Page.Description.css","app/layouts/page/topbar/SaveFailureNotice.css","app/shortcuts/ShortcutsDialog.css"]) {
      for (const { declarations } of cssRules(path)) {
        const role = declarations.match(/font-size:\s*var\(--text-ui-(title|body|control|caption)\);/)?.[1];
        if (!role) continue;
        expect(declarations, path).toContain(`line-height: var(--lh-ui-${role});`);
      }
    }
  });

  it('uses paired UI roles in calendar, feedback and supporting components', () => {
    for (const path of ["components/alert/Alert.css","components/calendar/components/date/Date.css","components/calendar/components/header/Header.css","components/calendar/components/weekdays/Weekdays.css","components/confirmation/Confirmation.css","components/count-badge/CountBadge.css","components/cover-attribution/CoverAttribution.css","components/date-label/DateLabel.css","components/date-picker/DatePicker.css","components/drag-ghost/DragGhost.css","components/missing-space-dialog/MissingSpaceDialog.css","components/picker-card/PickerCard.css"]) {
      for (const { declarations } of cssRules(path)) {
        const role = declarations.match(/font-size:\s*var\(--text-ui-(title|body|control|caption)\);/)?.[1];
        if (!role) continue;
        expect(declarations, path).toContain(`line-height: var(--lh-ui-${role});`);
      }
    }
  });

  it('uses paired UI roles in base, collection and welcome surfaces', () => {
    for (const path of ["components/shortcut-key/ShortcutKey.css","components/space-details/SpaceDetails.css","components/template-suggestions/TemplateSuggestions.css","components/toast/Toast.css","components/welcome-screen/WelcomeScreen.css","components/wiki/Wiki.css","design-system/styles/base.css","features/collection/components/card/CardTitleSection.css","features/collection/components/empty/CollectionEmptyState.css","features/collection/components/entry/CollectionEntry.css","features/collection/components/entry/CollectionEntryProperties.css","features/collection/components/note/preview/NotePreviewCard.css"]) {
      for (const { declarations } of cssRules(path)) {
        const role = declarations.match(/font-size:\s*var\(--text-ui-(title|body|control|caption)\);/)?.[1];
        if (!role) continue;
        expect(declarations, path).toContain(`line-height: var(--lh-ui-${role});`);
      }
    }
    expect(read('design-system/styles/base.css')).toContain('font-size: var(--text-md-body);');
  });

  it('uses paired UI roles in collection tables, search, PDF chrome and feature dialogs', () => {
    for (const path of ["features/collection/components/table/CollectionTable.css","features/collection/components/table/cells/CollectionTableCell.css","features/daily-notes/sidebar/DailyNotesList.css","features/markdown/editor/codemirror/fenced-code/FencedCodeActionsMenu.css","features/notes/shortcuts/NewFolderContent.css","features/pdf/PdfViewer.css","features/search/SearchOverlay.css","features/settings/settings-group/SettingsGroup.css","features/settings/space-page/SpacePage.css","features/settings/support-page/SupportPage.css","features/tags/shortcuts/NewTagContent.css","features/tasks/shortcuts/NewTaskContent.css","features/tasks/sidebar/Task.css"]) {
      for (const { declarations } of cssRules(path)) {
        const role = declarations.match(/font-size:\s*var\(--text-ui-(title|body|control|caption)\);/)?.[1];
        if (!role) continue;
        expect(declarations, path).toContain(`line-height: var(--lh-ui-${role});`);
      }
    }
    expect(read('features/pdf/PdfViewer.css')).toContain('line-height: 0;');
    expect(read('features/pdf/PdfViewer.css')).toContain('line-height: 1;');
  });
});

describe('document line-height authority', () => {
  it('uses a shared body sizing authority and line height for prose, code, table cells and reference clipping', () => {
    const tokens = read('design-system/tokens.css');
    expect(tokens).toContain('--text-md-body: 15px;');
    expect(tokens).toContain('--lh-md-body: 24px;');
    expect(tokens).toContain('--lh-ui-caption: 16px;');
    expect(tokens).toContain('--ls-md-body: 0;');
    const editor = read('features/markdown/editor/MarkdownEditor.css');
    expect(editor).toContain('height: var(--lh-md-body);');
    expect(editor).toContain('padding: calc(var(--lh-md-body) / 2) 0;');
    expect(read('app/layouts/page/reference/Reference.css')).toContain('max-height: calc(var(--lh-md-body) * 6);');
    const tablePath = 'features/markdown/editor/codemirror/table/integration/tableWidget.css';
    const table = read(tablePath);
    expect(table).toContain('min-height: var(--lh-md-body);');
    // Check each typography owner, including the inert intrinsic-size probe,
    // rather than counting repeated declarations of the shared token.
    const tableRules = [...cssRules(tablePath)];
    for (const selector of [
      '.cm-editor .cm-table-wrapper th',
      '.cm-editor .cm-table-wrapper td',
      '.cm-editor .cm-table-wrapper .cm-table-cell-wrapper .cm-editor .cm-content',
      '.cm-editor .cm-table-wrapper--auto-widths .cm-table-sizing-probe > .cm-table-sizing-cell',
    ]) {
      const matching = tableRules.filter(({ selectors }) =>
        selectors.split(',').some(item => item.trim().replace(/\s+/g, ' ') === selector));
      expect(matching.length, selector).toBeGreaterThan(0);
      expect(matching.flatMap(({ declarations }) =>
        [...declarations.matchAll(/(?:^|;)\s*font-size\s*:\s*([^;]+);/g)].map(([, value]) => value?.trim())),
        selector).toEqual(['var(--text-md-body)']);
      expect(matching.flatMap(({ declarations }) =>
        [...declarations.matchAll(/(?:^|;)\s*line-height\s*:\s*([^;]+);/g)].map(([, value]) => value?.trim())),
        selector).toEqual(['var(--lh-md-body)']);
    }
    expect(read('features/markdown/editor/codemirror/table/integration/tableDragGhost.css')).toContain('line-height: var(--lh-md-body);');
    expect(read('features/collection/components/note/preview/NotePageCanvas.css')).toContain('line-height: var(--lh-md-body);');
    const remaining: string[] = [];
    for (const path of sourceFiles(src)) {
      if (/--(?:lh-)?cm-content(?![\w-])/.test(strip(readFileSync(path, 'utf8')))) remaining.push(relative(src, path));
    }
    expect(remaining).toEqual([]);
  });
});

describe('canonical document typography consumers', () => {
  const editor = 'features/markdown/editor/MarkdownEditor.css';
  const preview = 'features/collection/components/note/preview/NotePageCanvas.css';

  it('shares document-body title and UI-body path metrics across embed headers', () => {
    const header = 'features/markdown/editor/codemirror/media-presentation/invalidEmbedCard.css';
    const rules = [...cssRules(header)];
    for (const selector of [
      '.cm-editor .cm-invalid-embed__title',
      '.cm-editor .cm-note-embed__title',
      '.cm-editor .cm-pdf-embed-controls .pdf-viewer__title',
    ]) {
      expect(fontSizes(header, selector)).toEqual(['var(--text-md-body)']);
      const rule = rules.find(({ selectors, declarations }) =>
        selectors.split(',').some(item => item.trim() === selector) && declarations.includes('font-size:'));
      expect(rule?.declarations).toContain('line-height: var(--lh-md-body);');
      expect(rule?.declarations).toContain('letter-spacing: var(--ls-md-body);');
      expect(rule?.declarations).toContain('font-weight: var(--fw-regular);');
    }
    for (const selector of ['.cm-editor .cm-invalid-embed__source', '.cm-editor .cm-note-embed__path']) {
      expect(fontSizes(header, selector)).toEqual(['var(--text-ui-body)']);
      const rule = rules.find(({ selectors }) => selectors.split(',').some(item => item.trim() === selector));
      expect(rule?.declarations).toContain('line-height: var(--lh-ui-body);');
      expect(rule?.declarations).toContain('font-weight: var(--fw-regular);');
      expect(rule?.declarations).toContain('color: var(--foreground-tertiary);');
    }
    expect(fontSizes('features/pdf/PdfViewer.css', '.pdf-viewer__title')).toEqual(['var(--text-ui-body)']);
  });

  it('uses body text in all document content projections and caption for supporting labels', () => {
    const bodyRules = [
      ['features/markdown/editor/codemirror/table/integration/tableDragGhost.css', '.cm-table-drag-ghost-cell'],
      [preview, '.note-page-canvas .markdown-blocks__table th'],
      [preview, '.note-page-canvas .markdown-blocks__table td'],
      ['app/layouts/page/reference/Reference.css', '.reference-entry__body'],
    ] as const;
    for (const [path, selector] of bodyRules) {
      expect(fontSizes(path, selector), path + ' ' + selector).toEqual(['var(--text-md-body)']);
      const rule = [...cssRules(path)].find(({ selectors }) => selectors.split(',').some(item => item.trim() === selector));
      expect(rule?.declarations).toContain('line-height: var(--lh-md-body);');
    }
    for (const [path, selector] of [
      [editor, '.cm-editor .cm-code-block-language'],
      [editor, '.cm-editor .cm-hr-labeled__text'],
      [preview, '.note-page-canvas .markdown-blocks__rule-label'],
    ] as const) {
      expect(fontSizes(path, selector)).toEqual(['var(--text-ui-caption)']);
      const rule = [...cssRules(path)].find(({ selectors }) => selectors.split(',').some(item => item.trim() === selector));
      expect(rule?.declarations).toContain('line-height: var(--lh-ui-caption);');
    }
    expect(fontSizes('features/markdown/editor/codemirror/embed/NoteEmbedWidget.css', '.cm-note-embed__icon-wrap--emoji')).toEqual(['var(--icon-emoji-inline)']);
  });

  it('uses low opacity for shared input and property text placeholders', () => {
    const input = [...cssRules('components/input/Input.css')];
    expect(input.find(({ selectors }) => selectors.trim() === '.input__field::placeholder')?.declarations).toContain('opacity: var(--opacity-low);');
    const utilities = [...cssRules('design-system/styles/utilities.css')];
    expect(utilities.find(({ selectors }) => selectors.trim() === '.placeholder')?.declarations).toContain('opacity: var(--opacity-low);');
    const property = [...cssRules('app/layouts/page/properties/AddPropertyRow.css')];
    expect(property.find(({ selectors }) => selectors.trim() === '.property-list__new-row .property-list__placeholder')?.declarations).toContain('opacity: var(--opacity-low);');
  });

  it('keeps title weight, placeholder opacity and non-sans tracking on their owners', () => {
    const title = [...cssRules('app/layouts/page/header/Page.Title.css')];
    expect(title.find(({ selectors }) => selectors.trim() === '.page-title')?.declarations).toContain('font-weight: var(--fw-bold);');
    expect(title.find(({ selectors }) => selectors.trim() === '.page-title__placeholder')?.declarations).toContain('opacity: var(--opacity-low);');
    const editable = [...cssRules('components/editable-text/EditableText.css')];
    expect(editable.find(({ selectors }) => selectors.trim() === ".editable-text[data-empty='true']::before")?.declarations).toContain('opacity: var(--opacity-low);');
    for (const [path, selector] of [
      [editor, '.cm-editor .tok-emphasis'],
      [editor, '.cm-editor .tok-code'],
      [editor, '.cm-editor .cm-code-block-line'],
      [editor, '.cm-editor .tok-tag .tok-tag-prefix:not(.tok-tag-prefix--emoji)'],
      [preview, '.note-page-canvas em'],
      [preview, '.note-page-canvas .rich-markdown-code'],
      [preview, '.note-page-canvas .markdown-blocks__code'],
      [preview, '.note-page-canvas .rich-markdown-tag .rich-markdown-tag-prefix'],
    ] as const) {
      expect([...cssRules(path)].find(({ selectors }) => selectors.trim() === selector)?.declarations, selector).toContain('letter-spacing: 0;');
    }
  });

  it('uses a fixed 96px collection cover height', () => {
    const banner = [...cssRules('features/collection/components/media/CollectionImage.css')].find(({ selectors }) => selectors.trim() === '.collection-image--banner');
    expect(banner?.declarations).toContain('height: 96px;');
    expect(banner?.declarations).toContain('flex: 0 0 96px;');
    expect(banner?.declarations).toContain('border-radius: var(--radius-sm);');
  });

  it('derives fenced code size from body typography without changing line height', () => {
    for (const [path, selector] of [
      [editor, '.cm-editor .cm-code-block-line'],
      [preview, '.note-page-canvas .markdown-blocks__code'],
    ] as const) {
      expect(fontSizes(path, selector)).toEqual(['calc(var(--text-md-body) * 0.9)']);
      const rule = [...cssRules(path)].find(({ selectors }) => selectors.trim() === selector);
      expect(rule?.declarations).toContain('line-height: var(--lh-md-body);');
    }
  });

  it('uses one shared marker-floor gutter and gap, and rounds only the card', () => {
    const rules = [...cssRules(editor)];
    const declarations = (selector: string) => rules.find(({ selectors }) =>
      selectors.trim().replace(/\s+/g, ' ') === selector)?.declarations;
    const line = declarations('.cm-editor .cm-code-block-line');
    expect(line).toMatch(/--code-gutter-width:\s*max\(\s*var\(--md-marker-width\),\s*calc\(var\(--code-gutter-digits, 2\) \* 1ch\)\s*\);/);
    expect(line).toMatch(/padding-inline-start:\s*calc\(\s*var\(--space-8\) \+ var\(--code-gutter-width\) \+ var\(--md-marker-text-gap\)\s*\);/);
    const number = rules.find(({ declarations }) => declarations.includes('content: counter(cm-code-block-line);'))?.declarations;
    expect(number).toContain('width: var(--code-gutter-width);');
    expect(number).toContain('left: var(--space-8);');
    expect(number).toContain('text-align: right;');
    expect(number).not.toMatch(/(?:^|;)\s*(?:font-size|font-family|line-height):/);
    for (const rule of rules.filter(({ selectors }) => selectors.includes('.cm-code-block-line'))) {
      expect(rule.declarations, rule.selectors).not.toMatch(/(?:^|;)\s*border(?:-[\w-]+)?-radius\s*:/);
    }
    expect(declarations('.cm-editor .cm-fenced-code-bg::before')).toContain('border-radius: var(--md-block-radius);');
    expect(declarations('.cm-editor .cm-code-block-line.cm-code-block-line--active')).toContain('background: var(--surface-selected);');
    const restingNumber = rules.find(({ declarations }) => declarations.includes('content: counter(cm-code-block-line);'));
    expect(restingNumber?.selectors.trim().replace(/\s+/g, '')).toBe(
      '.cm-editor.cm-code-block-line:not(.cm-code-block-line--first):not(.cm-code-block-line--last)::before'
    );
    expect(restingNumber?.declarations).toContain('color: var(--syntax-gutter-number);');
    const activeNumber = rules.find(({ selectors }) =>
      selectors.trim().replace(/\s+/g, '') ===
      '.cm-editor.cm-code-block-line.cm-code-block-line--active:not(.cm-code-block-line--first):not(.cm-code-block-line--last)::before'
    );
    expect(activeNumber?.declarations).toContain('color: var(--foreground-primary);');
    expect(read('design-system/syntax-tokens.css')).not.toMatch(/--syntax-active-line-number\s*:/);
    expect(read('design-system/syntax-tokens.css')).not.toMatch(/--syntax-active-line\s*:/);
  });

  it('keeps heading and fold-toggle metrics on the corresponding canonical document roles', () => {
    for (let level = 1; level <= 6; level++) {
      for (const [path, selector] of [
        [editor, `.cm-editor .tok-heading${level}`],
        [preview, `.note-page-canvas h${level}`],
      ] as const) {
        expect(fontSizes(path, selector)).toEqual([`var(--text-md-heading-${level})`]);
        const rule = [...cssRules(path)].find(({ selectors }) => selectors.trim() === selector);
        expect(rule?.declarations).toContain(`line-height: var(--lh-md-heading-${level});`);
        expect(rule?.declarations).toContain(`letter-spacing: var(--ls-md-heading-${level});`);
      }
      const fold = [...cssRules(editor)].find(({ selectors }) => selectors.trim() === `.cm-fold-toggle.cm-fold-heading-${level}`);
      expect(fold?.declarations).toContain(`line-height: var(--lh-md-heading-${level});`);
    }
  });

  it('retires compact and annotation tokens throughout app source', () => {
    const retired = /--(?:text-md-(?:compact|annotation)|lh-md-annotation)(?![\w-])/;
    const remaining: string[] = [];
    for (const path of sourceFiles(src)) {
      if (retired.test(strip(readFileSync(path, 'utf8')))) remaining.push(relative(src, path));
    }
    expect(remaining).toEqual([]);
  });
});

describe('shared Markdown marker geometry', () => {
  it('keeps the visual slot and source-backed footprint distinct', () => {
    const tokens = read('design-system/tokens.css');
    expect(tokens).toContain('--md-indent: 28px;');
    expect(tokens).toContain('--md-marker-width: 20px;');
    expect(tokens).toContain('--md-marker-height: var(--lh-md-body);');
    expect(tokens).toContain('--md-marker-text-gap: var(--space-8);');
    expect(tokens).toMatch(/--md-list-marker-width:\s*calc\(\s*var\(--md-marker-width\)\s*\+\s*var\(--md-marker-text-gap\)\s*\);/);
    expect(tokens).not.toContain('--md-base-space:');
    const css = read('features/markdown/editor/MarkdownEditor.css');
    expect(css).toMatch(/margin-right:\s*calc\(\s*var\(--md-marker-text-gap\)\s*-\s*var\(--task-marker-space-width,\s*0px\)\s*\);/);
    expect(css).toContain('margin-inline-end: var(--space-4);');
    expect(css).toContain('left: calc(-1 * var(--md-list-marker-width));');
    expect(css).toContain('background-position: var(--quote-bar-side) var(--quote-bar-offset, 0px) top 0;');
    expect(css).toContain('background-size: var(--quote-bar-width) 100%;');
  });
});

describe('retired typography and geometry tokens', () => {
  it('has no remaining runtime declarations, aliases or references to superseded tokens', () => {
    const retired = /--(?:(?:text|lh)-ui-secondary|(?:text|lh|ls)-(?:display|heading-[1-6])|text-md-(?:compact|annotation)|lh-md-annotation|text-body(?:-small)?|text-label(?:-small)?|text-caption|(?:lh|ls)-(?:body(?:-small)?|label(?:-small)?|caption)|(?:lh-)?cm-content|md-base-space)(?![\w-])/;
    const remaining: string[] = [];
    for (const path of sourceFiles(src)) {
      const content = strip(readFileSync(path, 'utf8'));
      for (const [index, line] of content.split('\n').entries()) {
        if (retired.test(line)) remaining.push(`${relative(src, path)}:${index + 1}: ${line.trim()}`);
      }
    }
    expect(remaining).toEqual([]);
  });
});


describe('shared settings entry spacing and typography', () => {
  it('preserves the owner-approved entry and group refinements', () => {
    const rules = [...cssRules('components/settings-entry/SettingsEntry.css')];
    const declarations = (selector: string) => rules.find((entry) => entry.selectors.trim() === selector)?.declarations;
    expect(declarations('.settings-entry')).toContain('padding: var(--space-10);');
    expect(declarations('.settings-entry__main')).toContain('gap: var(--space-4);');
    expect(declarations('.settings-entry__content')).toContain('gap: var(--space-2);');
    expect(declarations('.settings-entry__title')).not.toMatch(/(?:^|;)\s*font-weight\s*:/);
    expect(declarations('.settings-entry__title')).toContain('font-size: var(--text-ui-body);');
    expect(declarations('.settings-entry__description')).toContain('color: var(--foreground-tertiary);');
    expect(declarations('.settings-entry__description')).toContain('font-size: var(--text-ui-caption);');
    expect(declarations('.settings-entry__description')).toContain('line-height: var(--lh-ui-caption);');
    const group = [...cssRules('features/settings/settings-group/SettingsGroup.css')].find(({ selectors }) => selectors.trim() === '.settings-group__header');
    expect(group?.declarations).toContain('padding-inline: var(--space-10);');
    const header = 'app/layouts/sidebar/section/Section.Header.css';
    expect(fontSizes(header, '.section-header')).toEqual(['var(--text-ui-caption)']);
    expect(fontSizes('components/entry/Entry.css', '.section-header')).toEqual([]);
  });
});

describe('welcome screen supporting copy', () => {
  it('uses secondary foreground and the caption typography role', () => {
    const rule = [...cssRules('components/welcome-screen/WelcomeScreen.css')].find(({ selectors }) => selectors.trim() === '.welcome__description');
    expect(rule?.declarations).toContain('color: var(--foreground-secondary);');
    expect(rule?.declarations).toContain('font-size: var(--text-ui-caption);');
    expect(rule?.declarations).toContain('line-height: var(--lh-ui-caption);');
  });
});

describe('contained block surfaces and independent selection feedback', () => {
  const editor = 'features/markdown/editor/MarkdownEditor.css';
  const note = 'features/markdown/editor/codemirror/embed/NoteEmbedWidget.css';
  const invalid = 'features/markdown/editor/codemirror/media-presentation/invalidEmbedCard.css';
  const media = 'features/markdown/editor/codemirror/media-presentation/embedLayout.css';

  function declarationsFor(path: string, selector: string): string {
    const rules = [...cssRules(path)].filter((rule) =>
      rule.selectors.split(',').some((item) => item.trim() === selector),
    );
    expect(rules.length, selector).toBeGreaterThan(0);
    return rules.map((rule) => rule.declarations).join('\n');
  }

  it('keeps permanent code, note and invalid-card paint within their owning boxes', () => {
    const surfaces = [
      [editor, '.cm-editor .cm-fenced-code-bg::before'],
      [note, '.cm-media-block.cm-note-embed::before'],
      [invalid, '.cm-editor .cm-invalid-embed::before'],
    ] as const;
    for (const [path, selector] of surfaces) {
      const rule = declarationsFor(path, selector);
      expect(rule).toMatch(/(?:^|;)\s*inset:\s*0;/);
      expect(rule).not.toMatch(/(?:^|;)\s*inset-(?:inline|block)(?:-start|-end)?:/);
      expect(rule).toContain('pointer-events: none;');
      expect(rule).not.toMatch(/(?:^|;)\s*margin(?:-[\w-]+)?:/);
    }
    expect(declarationsFor(note, '.cm-note-embed__header')).toContain('padding: var(--space-6);');
    expect(declarationsFor(invalid, '.cm-editor .cm-invalid-embed__row')).toContain('padding: var(--space-4) var(--space-6);');
    expect(declarationsFor(note, '.cm-note-embed--nested > .cm-note-embed__header')).toContain('padding: 0;');
    expect(declarationsFor(invalid, '.cm-editor .cm-invalid-embed')).toContain('width: calc(100% - 1px);');
    // A nested invalid card is still a card, not a flat resolved note header.
    for (const { selectors, declarations } of cssRules(invalid)) {
      if (selectors.includes('.cm-invalid-embed__row') && selectors.includes('.cm-note-embed')) {
        expect(declarations).not.toMatch(/(?:^|;)\s*padding(?:-[\w-]+)?:/);
      }
    }
  });

  it('suppresses only the terminal synthetic break adjacent to blockified media', () => {
    expect(declarationsFor(media, '.cm-line > .cm-media-block + br:last-child').trim()).toBe('display: none;');
    expect(declarationsFor(media, '.cm-line > .cm-media-block + .cm-widgetBuffer + br:last-child').trim()).toBe('display: none;');
    expect(declarationsFor(media, '.cm-media-block + .cm-widgetBuffer')).toContain('height: 0;');
  });

  it('retains the blue object selection and ordinary-line navigation highlight as separate paint', () => {
    const selection = declarationsFor(media, '.cm-editor .cm-embed-object-selected::after');
    expect(selection).toContain('inset: -4px;');
    expect(selection).toContain('background: var(--surface-brand);');
    expect(selection).toContain('opacity: 0.12;');
    expect(selection).toContain('border-radius: calc(var(--md-block-radius) + 4px);');
    expect(selection).toContain('pointer-events: none;');
    expect(selection).toContain('z-index: 5;');
    const reveal = declarationsFor(editor, '.cm-reveal-bg::before');
    expect(reveal).toContain('inset-inline: calc(-1 * var(--space-6));');
    expect(reveal).toContain('inset-block: calc(-1 * var(--space-2));');
    expect(reveal).toContain('border-radius: var(--radius-sm);');
  });
});

describe('stable editor header and inline badge geometry', () => {
  const editor = 'features/markdown/editor/MarkdownEditor.css';
  const layout = 'features/markdown/editor/codemirror/media-presentation/embedLayout.css';

  it('reserves invalid action space and changes only visibility on hover or focus', () => {
    const rules = [...cssRules('features/markdown/editor/codemirror/media-presentation/MediaFloatingControls.css')]
      .map(({ selectors, declarations }) => ({ selectors: selectors.replace(/\/\*[\s\S]*?\*\//g, ''), declarations }));
    const base = rules.find(({ selectors }) => selectors.trim() === '.cm-embed-controls');
    expect(base?.declarations).toContain('flex: 0 0 auto;');
    const rest = rules.find(({ selectors }) => selectors.includes('.cm-embed-controls:not(.cm-embed-controls--always-visible)'));
    expect(rest?.declarations).toContain('opacity: 0;');
    expect(rest?.declarations).toContain('pointer-events: none;');
    const reveal = rules.find(({ selectors }) =>
      selectors.includes(".cm-invalid-embed:is(:hover, :focus-within, [data-menu-open='true'])") &&
      selectors.includes(".cm-note-embed:is(:hover, :focus-within, [data-menu-open='true'])"));
    expect(reveal?.declarations).toContain('opacity: 1;');
    expect(reveal?.declarations).toContain('pointer-events: auto;');
    expect(reveal?.declarations).not.toMatch(/(?:^|;)\s*(?:flex(?:-[\w-]+)?|display|width|height|padding(?:-[\w-]+)?|overflow|margin(?:-[\w-]+)?):/);
    const readOnly = [...cssRules(layout)].find(({ selectors }) =>
      selectors.includes(".cm-content[contenteditable='false'] .cm-invalid-embed__controls"));
    expect(readOnly?.declarations).toContain('display: none;');
    expect(readOnly?.selectors).toContain(".cm-note-embed__controls:not(:has(> .cm-note-embed-control--menu[data-locked-media-menu='true']))");
    const offsets = rules.filter(({ declarations }) => declarations.includes('margin-inline-end: -6px;'));
    expect(offsets).toHaveLength(1);
    expect(offsets[0]?.selectors.trim()).toBe('.cm-invalid-embed__row > .cm-embed-controls');
    expect(base?.declarations).not.toContain('margin-inline-end');
    expect(rest?.selectors).toContain('.cm-embed-controls:not(.cm-embed-controls--always-visible)');
    expect(reveal?.selectors).toContain('> .cm-note-embed__header > .cm-embed-controls');
    expect(reveal?.selectors).toContain('> .cm-invalid-embed__row > .cm-embed-controls');
    const pdf = [...cssRules('features/markdown/editor/codemirror/pdf/PdfEmbedWidget.css')].find(({ selectors }) =>
      selectors.trim().endsWith('.cm-embed-controls.cm-pdf-controls'));
    // PDF uses stable overlapping grid tracks; its resting action anchor
    // retains the same intrinsic track instead of collapsing a flex item.
    const pdfRules = [...cssRules('features/markdown/editor/codemirror/pdf/PdfEmbedWidget.css')];
    const header = pdfRules.find(({ selectors }) => selectors.trim() === '.cm-pdf-embed-controls');
    expect(header?.declarations).toContain('display: grid;');
    expect(header?.declarations).toContain('grid-template-columns: minmax(0, 1fr) auto;');
    expect(pdf?.declarations).toContain('grid-area: 1 / 2;');
    expect(pdf?.declarations).toContain('justify-self: end;');
    const pdfReveal = pdfRules.find(({ selectors }) => selectors.includes(":is(") && selectors.trim().endsWith('.cm-embed-controls.cm-pdf-controls'));
    expect(pdfReveal?.declarations).toContain('opacity: 1;');
    expect(pdfReveal?.declarations).toContain('pointer-events: auto;');
    expect(pdfReveal?.declarations).not.toMatch(/(?:^|;)\s*(?:grid[\w-]*|flex[\w-]*|display|width|height|padding[\w-]*|margin[\w-]*):/);
    expect(pdf?.declarations).toContain('opacity: 0;');
    expect(pdf?.declarations).toContain('pointer-events: none;');
  });

  it('keeps the proportional tag inline with font-native line metrics and its existing badge paint', () => {
    const tag = [...cssRules(editor)].find(({ selectors }) => selectors.trim() === '.cm-editor .tok-tag');
    expect(tag?.declarations).toContain('font-size: 0.9em;');
    expect(tag?.declarations).toContain('line-height: normal;');
    expect(tag?.declarations).not.toContain('line-height: var(--lh-md-body);');
    expect(tag?.declarations).toContain('padding: var(--md-badge-padding);');
    expect(read('features/markdown/editor/MarkdownEditor.css')).toMatch(/\.cm-editor\s*\{\s*--md-badge-padding:\s*0\.15em 0\.4em;/);
    expect(tag?.declarations).toContain('box-decoration-break: clone;');
    expect(tag?.declarations).toContain('-webkit-box-decoration-break: clone;');
    expect(tag?.declarations).toContain('background: var(--surface-accent-subtle);');
    expect(tag?.declarations).not.toMatch(/(?:^|;)\s*(?:display|height|position):/);
    const previewTag = [...cssRules('features/collection/components/note/preview/NotePageCanvas.css')].find(({ selectors }) => selectors.trim() === '.note-page-canvas .rich-markdown-tag');
    expect(previewTag?.declarations).toContain('font-size: 0.9em;');
    expect(previewTag?.declarations).toContain('background: var(--surface-accent-subtle);');
  });
});

describe('tag hash typography', () => {
  it('applies monospace only to the hash prefix, not tag labels or emoji', () => {
    const editor = [...cssRules('features/markdown/editor/MarkdownEditor.css')];
    const preview = [...cssRules('features/collection/components/note/preview/NotePageCanvas.css')];
    const find = (rules: typeof editor, selector: string) => rules.find(rule => rule.selectors.trim() === selector)?.declarations;
    expect(find(editor, '.cm-editor .tok-tag .tok-tag-prefix:not(.tok-tag-prefix--emoji)')).toMatch(/^\s*font-family:\s*var\(--font-mono\);\s*letter-spacing:\s*0;\s*$/);
    for (const selector of ['.cm-editor .tok-tag', '.cm-editor .tok-tag .tok-tag-prefix', '.cm-editor .tok-tag .tok-tag-prefix--emoji']) {
      const rule = find(editor, selector);
      expect(rule).toBeDefined();
      expect(rule).not.toMatch(/(?:^|;)\s*font-family:/);
    }
    expect(find(editor, '.cm-editor .tok-tag .tok-tag-prefix')).toContain('padding-right: 2px;');
    expect(find(editor, '.cm-editor .tok-tag .tok-tag-prefix--emoji')).toContain('opacity: 1;');
    expect(find(preview, '.note-page-canvas .rich-markdown-tag')).not.toMatch(/(?:^|;)\s*font-family:/);
    const prefix = find(preview, '.note-page-canvas .rich-markdown-tag .rich-markdown-tag-prefix');
    expect(prefix).toContain('font-family: var(--font-mono);');
    expect(prefix).toContain('padding-right: 2px;');
  });
});


describe('shared Markdown block radius', () => {
  it('owns regular and extra-small block corners centrally and retires per-component radius tokens', () => {
    expect(read('design-system/tokens.css')).toContain('--md-block-radius: var(--radius-md);');
    expect(read('design-system/tokens.css')).toContain('--radius-xs: var(--space-4);');
    expect(read('design-system/tokens.css')).toContain('--md-block-radius-xs: var(--radius-xs);');
    const remaining: string[] = [];
    for (const path of sourceFiles(src)) {
      if (/--(?:md-embed-radius|cm-table-border-radius)\b/.test(strip(readFileSync(path, 'utf8')))) remaining.push(relative(src, path));
    }
    expect(remaining).toEqual([]);
    const base = 'features/markdown/editor/';
    for (const path of [
      'MarkdownEditor.css',
      'codemirror/embed/NoteEmbedWidget.css',
      'codemirror/media-presentation/invalidEmbedCard.css',
      'codemirror/image/ImageWidget.css',
      'codemirror/pdf/PdfEmbedWidget.css',
    ]) {
      expect(read(base + path), path).toContain('border-radius: var(--md-block-radius);');
    }
    const selection = read(base + 'codemirror/table/integration/tableSelectionOverlay.css');
    expect(selection).toContain('border: 2px solid var(--border-accent);');
    expect(selection).toContain('border-radius: var(--md-block-radius-xs);');
    expect(read(base + 'codemirror/table/integration/tableDragGhost.css')).toContain('border-radius: max(0px, calc(var(--md-block-radius-xs) - 2px));');
    const table = read(base + 'codemirror/table/integration/tableWidget.css');
    expect(table).toContain('border-radius: var(--md-block-radius-xs);');
    expect(read(base + 'codemirror/blockRangeSelection.css')).toMatch(/\.cm-table-inner::after\s*\{[^}]*border-radius: calc\(var\(--md-block-radius-xs\) \+ var\(--md-block-object-selection-inline\)\) \/ calc\(var\(--md-block-radius-xs\) \+ var\(--md-block-selection-block\)\);/);
    for (const corner of ['start-start', 'start-end', 'end-start', 'end-end']) {
      expect(table).toContain('border-' + corner + '-radius: max(0px, calc(var(--md-block-radius-xs) - var(--cm-table-border-thickness)));');
    }
    const outer = [...cssRules(base + 'codemirror/table/integration/tableWidget.css')].find(rule => rule.selectors.trim() === '.cm-editor .cm-table-wrapper table' && rule.declarations.includes('border-collapse: separate;'));
    expect(outer?.declarations).not.toMatch(/(?:^|;)\s*overflow(?:-[xy])?\s*:/);
    expect(read(base + 'codemirror/blockRangeSelection.css')).toContain('border-radius: inherit;');
  });
});

describe('semantic block surface geometry', () => {
  const base = 'features/markdown/editor/codemirror/';
  const paint = base + 'semantic-block-selection/semanticBlockPaint.css';
  const object = base + 'blockRangeSelection.css';

  it('replaces the resting note, invalid and PDF card fill while semantic selection owns the halo', () => {
    const rules = [...cssRules(object)];
    const rule = rules.find(({ selectors }) =>
      selectors.includes('.cm-media-block:is(.cm-note-embed, .cm-invalid-embed, .cm-pdf-embed-container).cm-block-range-selected::before'));
    expect(rule?.selectors).toContain("[data-semantic-block-paint='semantic']");
    expect(rule?.declarations).toContain('background: transparent;');
    expect(read(object)).toContain('var(--md-local-card-surface-start, 0px)');
    expect(read(object)).toContain('var(--md-local-card-surface-end, 0px)');
  });

  it('shares root fallback and semantic media halo and compensates only default media caret reserve', () => {
    const halo = [...cssRules(object)].find(rule => rule.selectors.includes('.cm-media-block.cm-embed-object-selected::after'));
    expect(halo?.selectors).toContain('.cm-media-block.cm-block-range-selected::after');
    expect(halo?.declarations).toContain('background: var(--surface-selected-accent);');
    expect(halo?.declarations).toContain('opacity: 1;');
    expect(halo?.declarations).toContain('var(--md-local-card-surface-start, 0px)');
    expect(halo?.declarations).toContain('var(--md-local-card-surface-end, 0px)');
    const rules = [...cssRules(paint)];
    const centered = rules.find(rule => rule.selectors.includes("[data-media-width-default][data-align='center']"));
    expect(centered?.declarations).toContain('--md-local-card-start-reserve: 0.5px;');
    expect(centered?.declarations).toContain('--md-local-card-end-reserve: 0.5px;');
    const right = rules.find(rule => rule.selectors.includes("[data-media-width-default][data-align='right']"));
    expect(right?.declarations).toContain('--md-local-card-start-reserve: 1px;');
    expect(right?.declarations).toContain('--md-local-card-end-reserve: 0px;');
    const image = rules.find(rule => rule.selectors.includes('> .cm-image-container[data-media-width-default]'));
    expect(image?.declarations).toContain('--md-local-card-overhang: var(--md-block-card-overhang);');
  });

  it('anchors both image and PDF resize handles to the shared live surface and stacks them above selection paint', () => {
    const rules = [...cssRules(paint)];
    const media = '> :is(.cm-image-container, .cm-pdf-embed-container) > .cm-media-resize-handle--corner-';
    for (const [corner, side] of [['left', 'start'], ['right', 'end']] as const) {
      const rule = rules.find(({ selectors }) => selectors.includes(media + corner));
      expect(rule?.selectors).toContain('.cm-editor[data-semantic-block-paint]');
      expect(rule?.selectors).not.toContain('[data-media-width-default]');
      expect(rule?.declarations).toContain('inset-inline-' + side + ': calc(var(--space-2) - var(--md-local-card-surface-' + side + '));');
    }
    const handles = [...cssRules(base + 'media-presentation/embedLayout.css')].find(
      ({ selectors }) => selectors.trim() === '.cm-editor .cm-media-resize-handle');
    expect(handles?.declarations).toContain('z-index: 6;');
    const controls = [...cssRules(base + 'media-presentation/MediaFloatingControls.css')].find(
      ({ selectors }) => selectors.includes('.cm-embed-controls') && selectors.includes('.cm-pdf-embed-pagination'));
    expect(controls?.declarations.trim()).toBe('z-index: 6;');
    const pagination = [...cssRules(base + 'pdf/PdfEmbedWidget.css')].find(
      ({ selectors }) => selectors.trim().endsWith('.cm-pdf-embed-pagination'));
    expect(pagination?.declarations).toContain('position: relative;');
    expect(pagination?.declarations).not.toMatch(/(?:^|;)\s*(?:bottom|top|inset(?:-[\w-]+)?|z-index)\s*:/);
    expect(read(base + 'image/ImageWidget.css')).not.toContain('.cm-image-container > .cm-media-controls');
    const halo = [...cssRules(object)].find(rule => rule.selectors.includes('.cm-media-block.cm-embed-object-selected::after'));
    expect(halo?.declarations).toContain('z-index: 5;');
    expect(read(base + 'image/ImageWidget.css')).not.toContain('.cm-image-container > .cm-media-resize-handle');
  });

  it('uses the shared small radius on the transient selection marquee', () => {
    const marquee = [...cssRules(paint)].find(rule => rule.selectors.trim() === '.cm-semantic-block-marquee');
    expect(marquee?.declarations).toContain('border-radius: var(--radius-sm);');
    expect(marquee?.declarations).toContain('pointer-events: none;');
  });

  it('derives the card overhang from the shared text and object selection insets', () => {
    const tokens = read('design-system/tokens.css');
    expect(tokens).toContain('--md-block-selection-inline: var(--space-6);');
    expect(tokens).toContain('--md-block-selection-block: var(--space-2);');
    expect(tokens).toContain('--md-block-object-selection-inline: var(--space-2);');
    expect(tokens.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')).toContain('--md-block-card-overhang: max(0px, calc(var(--md-block-selection-inline) - var(--md-block-object-selection-inline)));');
    expect(read(paint)).toContain('inset-inline: calc(-1 * var(--md-block-selection-inline));');
    expect(read(paint)).toContain('inset-block: calc(-1 * var(--md-block-selection-block));');
  });

  it('extends permanent root card paint without changing measured layout or nested surfaces', () => {
    const rules = [...cssRules(paint)];
    const card = rules.find(({ selectors }) => selectors.includes('.cm-media-block:is(.cm-note-embed, .cm-invalid-embed, .cm-pdf-embed-container)::before'));
    expect(card?.selectors).toContain('.cm-editor[data-semantic-block-paint]');
    expect(card?.declarations).toContain('inset-inline-start: calc(-1 * var(--md-local-card-surface-start));');
    expect(card?.declarations).toContain('inset-inline-end: calc(-1 * var(--md-local-card-surface-end));');
    const local = rules.find(({ selectors }) => selectors.trim().endsWith('> .cm-media-block'));
    expect(local?.declarations).toContain('--md-local-card-overhang: 0px;');
    expect(local?.declarations).toContain('--md-local-card-start-reserve: 0px;');
    expect(local?.declarations).toContain('--md-local-card-end-reserve: 0px;');
    expect(local?.declarations).toContain('--md-local-card-surface-start: calc(var(--md-local-card-overhang) + var(--md-local-card-start-reserve));');
    expect(local?.declarations).toContain('--md-local-card-surface-end: calc(var(--md-local-card-overhang) + var(--md-local-card-end-reserve));');
    const fence = rules.find(({ selectors }) => selectors.includes('.cm-fenced-code-bg::before'));
    expect(fence?.declarations).toContain('inset-inline: calc(-1 * var(--md-block-card-overhang));');
    const pdf = rules.find(({ selectors }) => selectors.trim().endsWith('> .cm-pdf-embed-container::before'));
    expect(pdf?.declarations).toContain('background: var(--surface-raised);');
    expect(pdf?.declarations).toContain('box-shadow: var(--ring-inner), var(--ring-outer), var(--shadow-sm);');
    for (const rule of rules) {
      if (rule.selectors.includes('[data-media-width-default] > .cm-image-button')) {
        expect(rule.declarations).toContain('width: calc(100% + var(--md-image-visual-start) + var(--md-image-visual-end));');
        expect(rule.declarations).toContain('inset-inline-start: calc(-1 * var(--md-image-visual-start));');
        expect(rule.declarations).not.toMatch(/(?:^|;)\s*(?:margin|padding|height)\s*:/);
        continue;
      }
      expect(rule.declarations).not.toMatch(/(?:^|;)\s*(?:margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|width|height|max-width)\s*:/);
    }
    expect(read(object)).toContain('var(--md-local-card-surface-start, 0px)');
    expect(read(object)).toContain('var(--md-local-card-surface-end, 0px)');
    expect(read(object)).toContain('inset-inline: calc(-1 * var(--md-block-object-selection-inline));');
    expect(read(object)).toContain("data-semantic-block-paint='semantic'");
  });
});
