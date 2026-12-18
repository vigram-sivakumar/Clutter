import React from 'react';
import { IconImage } from './IconImage.jsx';
import { iconRegistry } from './iconRegistry';
import { DEFAULT_ICON_SIZE, DEFAULT_ICON_STROKE_WIDTH } from './iconDefaults';
/**
 * @param {{
 *   icon?: keyof typeof iconRegistry,
 *   emoji?: string | null,
 *   iconImage?: string | null,
 *   thumbnailSize?: number,
 *   thumbnailRadius?: number | string,
 *   size?: number,
 *   slotSize?: number,
 *   strokeWidth?: number,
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
  className,
}) {
  const Icon =
    icon && Object.hasOwn(iconRegistry, icon) ? iconRegistry[icon] : null;
  // Unless a caller asks for its own stroke width (a large illustration that relies on the scaling, say), the line is
  // the shared default at every size: drawn in screen pixels, not in the SVG's own units.
  const hasFixedStroke = strokeWidth === undefined;
  const style = {
    '--app-icon-size': `${slotSize}px`,
  };
  const glyph = emoji ? (
    <span className="emoji-icon">{emoji}</span>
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
      style={style}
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
