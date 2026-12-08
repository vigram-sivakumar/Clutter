import { describe, expect, it } from 'vitest';
import {
  applyTagStyle,
  normalizeTagName,
  formatTagDisplayLabel,
  serializeTagName,
  type TagStyle,
} from './Tag';

describe('normalizeTagName', () => {
  it('lowercases mixed-case input', () => {
    expect(normalizeTagName('Project')).toBe('project');
    expect(normalizeTagName('PROJECT')).toBe('project');
    expect(normalizeTagName('project')).toBe('project');
  });

  it('treats hyphen and underscore as the same identity', () => {
    expect(normalizeTagName('product-design')).toBe(normalizeTagName('product_design'));
  });

  it('folds case AND separator together — all separator/case variants share one identity', () => {
    const variants = [
      'product-design',
      'product_design',
      'Product-design',
      'Product_design',
      'product-Design',
      'product_Design',
      'Product-Design',
      'Product_Design',
      'PRODUCT-DESIGN',
    ];

    const identities = new Set(variants.map(normalizeTagName));
    expect(identities.size).toBe(1);
    expect(identities.has('product design')).toBe(true);
  });

  it('collapses a run of separators to a single space', () => {
    expect(normalizeTagName('product--design')).toBe('product design');
    expect(normalizeTagName('product-_design')).toBe('product design');
  });
});

describe('formatTagDisplayLabel', () => {
  it('leaves a tag with no separator unchanged', () => {
    expect(formatTagDisplayLabel('project')).toBe('project');
  });

  it('replaces a hyphen with a space, preserving casing', () => {
    expect(formatTagDisplayLabel('Product-design')).toBe('Product design');
  });

  it('replaces an underscore with a space, preserving casing', () => {
    expect(formatTagDisplayLabel('product_design')).toBe('product design');
  });

  it('preserves casing exactly — never forces lowercase', () => {
    expect(formatTagDisplayLabel('Product_Design')).toBe('Product Design');
  });
});

describe('serializeTagName', () => {
  it('replaces a space with a hyphen — the canonical serialized separator', () => {
    expect(serializeTagName('Product design')).toBe('Product-design');
  });

  it('leaves a tag with no space unchanged', () => {
    expect(serializeTagName('project')).toBe('project');
  });

  it('is the inverse of formatTagDisplayLabel for a hyphen-separated name', () => {
    const original = 'Product-design';
    expect(serializeTagName(formatTagDisplayLabel(original))).toBe(original);
  });
});

describe('applyTagStyle', () => {
  it.each([
    ['lowercase', 'design-system', 'design-system'],
    ['sentence', 'design-system', 'Design-system'],
    ['title', 'design-system', 'Design-System'],
    ['lowercase', 'Design-System', 'design-system'],
    ['sentence', 'Design-System', 'Design-system'],
    ['title', 'DESIGN-SYSTEM', 'Design-System'],
    ['sentence', 'design', 'Design'],
    ['title', 'a-b-c', 'A-B-C'],
  ] as [TagStyle, string, string][])('%s: %s → %s', (style, input, expected) => {
    expect(applyTagStyle(input, style)).toBe(expected);
  });

  it('only changes letter case — separators are kept exactly as typed', () => {
    expect(applyTagStyle('design_system', 'title')).toBe('Design_System');
    expect(applyTagStyle('design system', 'sentence')).toBe('Design system');
    expect(applyTagStyle('a--b', 'title')).toBe('A--B');
  });

  it('leaves characters without case alone (digits, CJK, emoji)', () => {
    expect(applyTagStyle('2026-plan', 'title')).toBe('2026-Plan');
    expect(applyTagStyle('日本語-notes', 'title')).toBe('日本語-Notes');
    expect(applyTagStyle('ß-test', 'title')).toBe('ß-Test');
  });

  it('never changes tag identity', () => {
    for (const style of ['lowercase', 'sentence', 'title'] as const) {
      for (const name of ['design-system', 'Design_System', 'ÉCOLE-Paris', 'ß-test']) {
        expect(normalizeTagName(applyTagStyle(name, style))).toBe(normalizeTagName(name));
      }
    }
  });

  it('is idempotent', () => {
    for (const style of ['lowercase', 'sentence', 'title'] as const) {
      for (const name of ['design-system', 'DESIGN_SYSTEM', 'ÉCOLE-paris', 'ß-test', 'ǆ-x', 'ΑΣ-ΣΑ', 'İstanbul-Plan']) {
        const once = applyTagStyle(name, style);
        expect(applyTagStyle(once, style)).toBe(once);
      }
    }
  });
});


describe('tag display style', () => {
  it('changes only the displayed label', () => {
    expect(formatTagDisplayLabel('DESIGN_system', 'original')).toBe('DESIGN system');
    expect(formatTagDisplayLabel('DESIGN_system', 'lowercase')).toBe('design system');
    expect(formatTagDisplayLabel('DESIGN_system', 'sentence')).toBe('Design system');
    expect(formatTagDisplayLabel('DESIGN_system', 'title')).toBe('Design System');
  });
});
