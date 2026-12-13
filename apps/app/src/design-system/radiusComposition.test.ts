import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');

describe('radius composition', () => {
  it.each([
    ['app/layouts/page/body/CollectionHeaderAction.css', '.collection-header-actions__group', 'var(--radius-lg)', 'var(--space-2)'],
    ['components/menu/Menu.css', '.menu', 'var(--radius-xxl)', 'var(--space-6)'],
    ['components/property-list/PropertyList.css', '.property-list__url-actions', 'var(--radius-sm)', 'var(--space-2)'],
    ['app/layouts/page/cover/Page.Cover.css', '.page__cover__actions', 'var(--radius-md)', '3px'],
    ['features/collection/components/entry/CollectionEntry.css', '.collection-entry__actions', 'var(--radius-md)', 'var(--space-2)'],
    ['components/tabs/Tabs.css', '.tabs--filled', 'var(--radius-lg)', 'var(--space-2)'],
    ['features/markdown/editor/codemirror/mediaPresentation/MediaFloatingControls.css', '.cm-media-controls', 'var(--radius-md)', 'var(--space-2)'],
  ])('derives nested radii in %s', (path, parent, radius, padding) => {
    const css = read(path).replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, selector]) => selector?.trim() === parent)?.[2];
    expect(rule).toContain('--group-radius: ' + radius + ';');
    expect(rule).toContain('--group-padding: ' + padding + ';');
    expect(rule).toContain('border-radius: var(--group-radius);');
    expect(rule).toContain('padding: var(--group-padding);');
    if (parent === '.collection-entry__actions') {
      expect(rule).toContain('--collection-action-radius: max(0px, calc(var(--group-radius) - var(--group-padding)));');
      expect(read('features/tasks/page/TaskTitleActions.tsx')).toContain("borderRadius: 'var(--collection-action-radius)'");
    } else {
      expect(css).toContain('border-radius: max(0px, calc(var(--group-radius) - var(--group-padding)));');
    }
    expect(css).not.toContain('--group-padding: var(--group-padding);');
  });

  it('derives collection media corners from the one-pixel card inset', () => {
    const css = read('features/collection/components/card/CollectionCard.css');
    expect(css).toContain('--collection-card-edge-inset: 1px;');
    expect(css).toContain('calc(var(--collection-card-radius) - var(--collection-card-edge-inset))');
    expect(css).toContain('border-start-start-radius: var(--collection-card-media-radius);');
    expect(css).toContain('border-start-end-radius: var(--collection-card-media-radius);');
  });

  it('derives collection thumbnail image corners from the frame and its existing inset', () => {
    const css = read('features/collection/components/media/CollectionMedia.css');
    expect(css).toContain('--collection-media-radius: var(--radius-sm);');
    expect(css).toContain('--collection-media-inset: 1px;');
    expect(css).toContain('padding: var(--collection-media-inset);');
    expect(css).toContain('border-radius: var(--collection-media-radius);');
    const frame = css.split('.collection-media {')[1]?.split('}')[0];
    expect(frame).toContain('--collection-image-radius: max(0px, calc(var(--collection-media-radius) - var(--collection-media-inset)));');
    const image = read('features/collection/components/media/CollectionImage.css');
    expect(image.split('.collection-image {')[1]?.split('}')[0])
      .toContain('border-radius: var(--collection-image-radius, 0px);');
    expect(image.split('.collection-image--banner {')[1]?.split('}')[0])
      .toContain('border-radius: var(--radius-sm);');
  });

  it.each(['Asset', 'Unsplash'])('derives %s cover picker tile image corners from the frame and inset', (source) => {
    const css = read('app/layouts/page/cover/image-picker/ImagePicker.' + source + '.css');
    const prefix = '.image-picker-' + source.toLowerCase();
    const frame = css.split(prefix + '__item {')[1]?.split('}')[0];
    const image = css.split(prefix + '__image {')[1]?.split('}')[0];
    expect(frame).toContain('--image-picker-tile-radius: var(--radius-md);');
    expect(frame).toContain('--image-picker-tile-inset: 1px;');
    expect(frame).toContain('border-radius: var(--image-picker-tile-radius);');
    expect(frame).toContain('padding: var(--image-picker-tile-inset);');
    expect(image).toContain('border-radius: max(0px, calc(var(--image-picker-tile-radius) - var(--image-picker-tile-inset)));');
    if (source === 'Unsplash') {
      expect(css.split(prefix + '__placeholder {')[1]?.split('}')[0])
        .toContain('border-radius: max(0px, calc(var(--image-picker-tile-radius) - var(--image-picker-tile-inset)));');
    }
  });

  it('preserves coincident page and nested embed boundaries', () => {
    const page = read('app/layouts/page/Page.css');
    expect(page.split('.page__document {')[1]?.split('}')[0]).toContain('border-radius: inherit;');
    const embed = read('features/markdown/editor/codemirror/embed/NoteEmbedWidget.css');
    expect(embed.split('.cm-note-embed.cm-note-embed--nested::before {')[1]?.split('}')[0]).toContain('background-color: transparent;');
  });

  it('derives expanded editor object selection corners from the actual outsets', () => {
    const css = read('features/markdown/editor/codemirror/blockRangeSelection.css');
    expect(css).toContain('calc(var(--md-block-radius) + var(--md-block-object-selection-inline)) / calc(var(--md-block-radius) + var(--md-block-selection-block))');
    expect(css).not.toContain('--image-halo-start-radius');
    expect(css).not.toContain('--image-halo-end-radius');
    expect(css).toContain('calc(var(--md-block-radius-xs) + var(--md-block-object-selection-inline)) / calc(var(--md-block-radius-xs) + var(--md-block-selection-block))');
    expect(css).toContain('border-radius: inherit;');
  });
});
