import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { emojis } from './emoji';

const require = createRequire(import.meta.url);

describe('EmojiTray catalogue projection', () => {
  it('retains every upstream entry in order and all picker/search/skin-tone data, without unused metadata', () => {
    // Node require bypasses Vite's transform: compare actual source JSON with
    // the catalogue imported through the exact production consumer module.
    const original = require('emojibase-data/en/data.json') as typeof emojis;
    const expected = original.map(({ hexcode, emoji, label, group, tags, skins }) => ({
      hexcode, emoji, label,
      ...(group === undefined ? {} : { group }),
      ...(tags === undefined ? {} : { tags }),
      ...(skins === undefined ? {} : { skins: skins.map(({ tone, emoji }) => ({ tone, emoji })) }),
    }));
    expect(emojis).toStrictEqual(JSON.parse(JSON.stringify(expected)));
    expect(emojis.length).toBeGreaterThan(0);
  });
});
