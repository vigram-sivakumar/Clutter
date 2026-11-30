import source from 'emojibase-data/en/data.json';

// Vite projects the catalogue to this exact consumer contract in every mode.
// Keep the upstream types for the fields retained, including skin-tone data.
type SourceEmoji = (typeof source)[number];
type Skin = NonNullable<SourceEmoji['skins']>[number];
export type TrayEmoji = Pick<SourceEmoji, 'hexcode' | 'emoji' | 'label' | 'group' | 'tags'> & {
  readonly skins?: readonly Pick<Skin, 'tone' | 'emoji'>[];
};

export const emojis: readonly TrayEmoji[] = source;
