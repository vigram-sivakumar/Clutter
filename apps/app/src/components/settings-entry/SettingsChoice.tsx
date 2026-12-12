import { useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@components/button/Button';
import { Menu } from '@components/menu/Menu';
import { MenuItem } from '@components/menu/MenuItem';
import { Overlay } from '@components/overlay/Overlay';
import { AppIcon } from '@shared/icon';
import { SettingsEntry } from './SettingsEntry';

interface ChoiceOption<T> {
  readonly value: T;
  readonly label: string;
  /** Optional example rather than the label, which remains the accessible name. */
  readonly content?: ReactNode;
}

interface SettingsChoiceProps<T> {
  readonly title: string;
  readonly description: string;
  readonly choice: T;
  readonly options: readonly ChoiceOption<T>[];
  readonly onChange: (value: T) => void;
  readonly selectedContent?: ReactNode;
}

/** The existing settings dropdown pattern, shared by scalar choices. The caller owns the value and its write. */
export function SettingsChoice<T extends string | number>({
  title, description, choice, options, onChange, selectedContent,
}: SettingsChoiceProps<T>) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.value === choice);
  const idScope = useId();
  const optionId = (value: T) => `${idScope}-${typeof value}-${encodeURIComponent(String(value))}`;

  return (
    <SettingsEntry title={title} description={description} trailing={
      <>
        <Button
          ref={triggerRef}
          variant="outline"
          size="large"
          trailing={<AppIcon icon="caretDown" size={12} />}
          isActive={menuOpen}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={`${title}: ${selected?.label}`}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {selectedContent ?? selected?.content ?? selected?.label}
        </Button>
        <Overlay open={menuOpen} onClose={() => setMenuOpen(false)} anchorRef={triggerRef} side="bottom" alignment="end">
          <Menu size="medium" preferredActiveId={selected ? optionId(selected.value) : null}>
            {options.map((option) => (
              <MenuItem
                key={option.value}
                id={optionId(option.value)}
                aria-label={option.label}
                aria-current={option.value === choice || undefined}
                trailing={option.value === choice ? <AppIcon icon="tick" /> : undefined}
                onClick={() => {
                  onChange(option.value);
                  setMenuOpen(false);
                }}
              >
                {option.content ?? option.label}
              </MenuItem>
            ))}
          </Menu>
        </Overlay>
      </>
    } />
  );
}
