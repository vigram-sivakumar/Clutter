// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditorScrollTraceLifecycle } from './editorScrollTraceLifecycle';

describe('editor scroll lifecycle trace', () => {
  it('distinguishes same-node reattachment from image replacement, excludes nested widgets and reads no content', () => {
    const root = document.createElement('div');
    root.className = 'cm-editor';
    root.innerHTML = '<div class="cm-content"><div class="cm-line"><div class="cm-media-block cm-image-container" data-block-range-from="1" data-block-range-to="9"><button class="cm-image-button"><img class="tok-image" alt="PRIVATE"></button></div></div><div class="cm-line"><div class="cm-media-block cm-note-embed" data-block-range-from="10" data-block-range-to="20"><div class="cm-note-embed__content"><div class="cm-editor"><div class="cm-media-block cm-image-container" data-block-range-from="0" data-block-range-to="3"><button class="cm-image-button"><img class="tok-image"></button></div></div></div></div></div></div>';
    const content = root.querySelector<HTMLElement>('.cm-content')!;
    const trace = new EditorScrollTraceLifecycle(root, content);
    const first = trace.snapshot();
    expect(first.count).toBe(2);
    expect(first.widgets[0]!.image).not.toBeNull();
    expect(first.widgets[1]!.image).toBeNull();
    expect(first.widgets[1]!.nested).not.toBeNull();
    expect(JSON.stringify(first)).not.toContain('PRIVATE');
    const image = root.querySelector<HTMLImageElement>('img')!;
    const button = image.parentElement!;
    const observer = new MutationObserver(() => {});
    observer.observe(content, { childList: true, subtree: true });
    try {
      image.remove();
      button.append(image);
      const reattached = trace.mutations(observer.takeRecords());
      expect(reattached.records.flatMap(r => r.removed).map(n => n.id)).toContain(first.widgets[0]!.image);
      expect(reattached.records.flatMap(r => r.added).map(n => n.id)).toContain(first.widgets[0]!.image);
      expect(trace.snapshot()).toEqual(first);
      image.replaceWith(image.cloneNode());
      const changed = trace.snapshot();
      expect(changed.widgets[0]!.widget).toBe(first.widgets[0]!.widget);
      expect(changed.widgets[0]!.image).not.toBe(first.widgets[0]!.image);
      expect(changed.widgets[1]).toEqual(first.widgets[1]);
    } finally { observer.disconnect(); }
  });
});
