import React from 'react';
import { IconImage } from './IconImage.jsx';
import { NoteCard } from './NoteCard.jsx';
import { iconRegistry } from './iconRegistry';
import { DEFAULT_ICON_SIZE, DEFAULT_ICON_STROKE_WIDTH, SMALL_ICON_SIZE } from './iconDefaults';
/**
 * @param {{
 *   icon?: keyof typeof iconRegistry,
 *   emoji?: string | null,
 *   iconImage?: string | null,
 *   thumbnailSize?: number,
 *   thumbnailRadius?: number | string,
 *   size?: number,
 *   slotSize?: number, // the size a custom image (`iconImage`) is drawn at; the glyph wrapper is always `--icon-wrapper`
 *   strokeWidth?: number,
 *   noteId?: string | null, // the note a `note` icon stands for: drawn as that note's own NoteCard, not the system glyph
 *   day?: number | null, // a daily note's day of the month: `calendarToday` with a day is drawn as the daily NoteCard
 *   className?: string,
 * }} props
 */
export function AppIcon({
  icon,
  emoji,
  iconImage,
  thumbnailSize,
  thumbnailRadius,
  size = DEFAULT_ICON_SIZE,
  slotSize = 20,
  strokeWidth,
  noteId,
  day,
  className,
}) {
  // At the small size (12px) an icon with a designed `<name>Sm` asset draws that one, snapped to the 12px grid, instead of
  // a 16px asset scaled down. Callers keep naming the icon (`dismiss`), and `data-icon` stays that name.
  const smallName = `${icon}Sm`;
  const name = size <= SMALL_ICON_SIZE && icon && Object.hasOwn(iconRegistry, smallName) ? smallName : icon;
  const Icon = name && Object.hasOwn(iconRegistry, name) ? iconRegistry[name] : null;
  // Unless a caller asks for its own stroke width (a large illustration that relies on the scaling, say), the line is
  // the shared default at every size: drawn in screen pixels, not in the SVG's own units.
  const hasFixedStroke = strokeWidth === undefined;
  const glyph = emoji ? (
    <span className="emoji-icon">{emoji}</span>
  ) : (icon === 'note' || icon === 'template') && noteId ? (
    <NoteCard noteId={noteId} variant={icon} />
  ) : icon === 'calendarToday' && day ? (
    <NoteCard variant="daily" day={day} />
  ) : Icon ? (
    <Icon
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      strokeWidth={strokeWidth ?? DEFAULT_ICON_STROKE_WIDTH}
    />
  ) : null;
  return (
    // `data-icon` names the icon for CSS that styles one by kind (e.g. the selection tick in a menu row).
    <span
      className={`app-icon${hasFixedStroke ? ' app-icon--fixed-stroke' : ''} ${className || ''}`}
      data-icon={!emoji ? icon : undefined}
    >
      {iconImage ? (
        <IconImage
          reference={iconImage}
          size={thumbnailSize ?? slotSize}
          radius={thumbnailRadius}
          fallback={glyph}
        />
      ) : (
        glyph
      )}
    </span>
  );
}
