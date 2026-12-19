import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import emojis from 'emojibase-data/en/data.json';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Input } from '../input/Input.jsx';
import { Overlay } from '../overlay/Overlay';

const skinTones = [
  { tone: null, emoji: '👍', label: 'Default' },
  { tone: 1, emoji: '👍🏻', label: 'Light skin tone' },
  { tone: 2, emoji: '👍🏼', label: 'Medium-light skin tone' },
  { tone: 3, emoji: '👍🏽', label: 'Medium skin tone' },
  { tone: 4, emoji: '👍🏾', label: 'Medium-dark skin tone' },
  { tone: 5, emoji: '👍🏿', label: 'Dark skin tone' },
];

const categories = [
  { id: 'people-emotion', label: 'People & Emotion', icon: 'smile', groups: [0, 1] },
  { id: 'animals-nature', label: 'Animals & Nature', icon: 'butterfly', groups: [3] },
  { id: 'food-drink', label: 'Food & Drink', icon: 'cherry', groups: [4] },
  { id: 'travel-places', label: 'Travel & Places', icon: 'car', groups: [5] },
  { id: 'activities', label: 'Activities', icon: 'giftBox', groups: [6] },
  { id: 'symbols', label: 'Symbols', icon: 'heart', groups: [7, 8] },
  { id: 'flags', label: 'Flags', icon: 'flag', groups: [9] },
];

function emojiForTone(entry, tone) {
  return entry.skins?.find((skin) => skin.tone === tone)?.emoji ?? entry.emoji;
}

export function EmojiTray({ onSelect, tone, onToneChange, onRemove, hasIcon }) {
  const [query, setQuery] = useState('');
  const [skinToneOpen, setSkinToneOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState(categories[0].id);
  const trayId = useId();
  const skinToneButton = useRef(null);
  const gridRef = useRef(null);
  const searchRef = useRef(null);
  const selectedTone = skinTones.find((entry) => entry.tone === tone) ?? skinTones[0];

  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
  }, []);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = emojis.filter(({ label, tags }) =>
      !label.startsWith('regional indicator') &&
      (label.toLowerCase().includes(term) || tags?.join(' ').toLowerCase().includes(term))
    );
    return categories.flatMap((category) => {
      const entries = matches.filter(({ group }) => category.groups.includes(group));
      return entries.length ? [{ ...category, entries }] : [];
    });
  }, [query]);

  useEffect(() => {
    const grid = gridRef.current;
    const updateActiveCategory = () => {
      let visible = results[0]?.id;
      const top = grid.getBoundingClientRect().top;
      for (const { id } of results) {
        const start = grid.ownerDocument.getElementById(trayId + '-' + id);
        if (start.getBoundingClientRect().top > top + 8) break;
        visible = id;
      }
      setActiveCategory(visible);
    };
    updateActiveCategory();
    grid.addEventListener('scroll', updateActiveCategory, { passive: true });
    return () => grid.removeEventListener('scroll', updateActiveCategory);
  }, [results, trayId]);

  function scrollToCategory(id) {
    const start = gridRef.current.ownerDocument.getElementById(trayId + '-' + id);
    if (!start) return;
    setActiveCategory(id);
    start.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
  }

  return (
    <div className="emoji-tray">
      <div className="emoji-tray__header">
        <Input
          ref={searchRef}
          type="search"
          leading={<AppIcon icon="magnifyingGlass" />}
          value={query}
          aria-label="Search emoji"
          placeholder="Search emoji"
          onChange={(event) => {
            gridRef.current.scrollTop = 0;
            setQuery(event.target.value);
          }}
        />
        {onRemove && (
          <Button
            isIconOnly
            variant="outline-fill"
            aria-label="Remove icon"
            disabled={!hasIcon}
            onClick={onRemove}
          >
            <AppIcon icon="delete" />
          </Button>
        )}
      </div>

      <div ref={gridRef} className="emoji-tray__grid">
        {results.flatMap(({ id, entries }) =>
          entries.map((entry, index) => {
            const emoji = emojiForTone(entry, tone);
            return (
              <button
                key={entry.hexcode}
                id={index === 0 ? trayId + '-' + id : undefined}
                type="button"
                className="emoji-tray__item"
                aria-label={entry.label}
                title={entry.label}
                onClick={() => onSelect(emoji)}
              >
                {emoji}
              </button>
            );
          })
        )}
        {results.length === 0 && <span className="emoji-tray__empty" role="status">No matching emoji</span>}
      </div>

      <div className="emoji-tray__categories" role="group" aria-label="Emoji categories">
        {categories.map(({ id, label, icon }) => (
          <Button
            key={id}
            isIconOnly
            isActive={activeCategory === id}
            aria-label={label}
            aria-pressed={activeCategory === id}
            onClick={() => scrollToCategory(id)}
          >
            <AppIcon icon={icon} size={18} />
          </Button>
        ))}
        <Button
          ref={skinToneButton}
          isIconOnly
          aria-label="Skin tone"
          aria-haspopup="dialog"
          aria-expanded={skinToneOpen}
          onClick={() => setSkinToneOpen((open) => !open)}
        >
          {selectedTone.emoji}
        </Button>
        <Overlay
          anchorRef={skinToneButton}
          open={skinToneOpen}
          onClose={() => setSkinToneOpen(false)}
          side="top"
          alignment="end"
        >
          <div className="emoji-tray__skin-tones" role="dialog" aria-label="Preferred skin tone">
            {skinTones.map(({ tone: value, emoji, label }) => (
              <Button
                key={label}
                isIconOnly
                aria-label={label}
                aria-pressed={tone === value}
                onClick={() => {
                  onToneChange(value);
                  setSkinToneOpen(false);
                }}
              >
                {emoji}
              </Button>
            ))}
          </div>
        </Overlay>
      </div>
    </div>
  );
}
