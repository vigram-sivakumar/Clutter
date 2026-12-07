import { useContext, type ReactNode } from 'react';
import { AppThumbnail } from '@shared/thumbnail';
import { IdentityImageContext } from './IdentityImageContext';
import './AppIcon.css';
import { iconRegistry } from './iconRegistry';
import type { SystemIcon } from './types';

import { DEFAULT_ICON_SIZE, DEFAULT_ICON_STROKE_WIDTH } from './iconDefaults';

export interface AppIconProps {
  icon?: SystemIcon;
  emoji?: string | null;
  /** Persisted Space-relative image identity; resolved only by the Space provider. */
  iconImage?: string | null;
  thumbnailSize?: number;
  thumbnailRadius?: number;
  size?: number;
  slotSize?: number;
  strokeWidth?: number;
  className?: string;
}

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
}: AppIconProps) {
  const Icon = icon ? iconRegistry[icon] : null;
  // Unless a caller asks for its own stroke width (a large illustration that relies on the scaling, say), the line is
  // the shared default at every size: drawn in screen pixels, not in the SVG's own units.
  const hasFixedStroke = strokeWidth === undefined;
  const style = {
    '--app-icon-size': `${slotSize}px`,
  } as React.CSSProperties;

  const glyph = emoji ? (
    <span className="emoji-icon">{emoji}</span>
  ) : Icon ? (
    <Icon width={size} height={size} strokeWidth={strokeWidth ?? DEFAULT_ICON_STROKE_WIDTH} />
  ) : null;

  return (
    // `data-icon` names the icon for CSS that styles one by kind (e.g. the selection tick in a menu row).
    <span
      className={`app-icon${hasFixedStroke ? ' app-icon--fixed-stroke' : ''} ${className || ''}`}
      style={style}
      data-icon={!emoji ? icon : undefined}
    >
      {iconImage ? (
        <IdentityImage reference={iconImage} size={thumbnailSize ?? slotSize} radius={thumbnailRadius} fallback={glyph} />
      ) : glyph}
    </span>
  );
}

/** Only custom image identities subscribe to the resolver, not ordinary
 * system icons. The outer AppIcon slot and its consumer classes stay intact. */
function IdentityImage({ reference, size, radius, fallback }: { reference: string; size: number; radius?: number; fallback: ReactNode }) {
  const resolve = useContext(IdentityImageContext);
  const src = resolve(reference);
  return src ? <AppThumbnail src={src} size={size} radius={radius} outline="shape" fallback={fallback} showFallbackWhileLoading /> : <>{fallback}</>;
}
