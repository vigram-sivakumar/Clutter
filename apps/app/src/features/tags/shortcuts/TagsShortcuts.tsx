import { AppIcon } from '@shared/icon';
import { Section } from '@app/layouts/sidebar/section/Section';
import { Navigation } from '@app/layouts/sidebar/navigation/Navigation';

import { tagsShortcuts } from './tagsShortcuts.config';

export function TagsShortcuts({ onRequestNewTag }: { onRequestNewTag: () => void }) {
  return (
    <Section>
      {tagsShortcuts.map(shortcut => (
        <Navigation key={shortcut.id} title={shortcut.title} leading={<AppIcon icon={shortcut.icon} />} disabled={shortcut.disabled} onClick={onRequestNewTag} />
      ))}
    </Section>
  );
}
