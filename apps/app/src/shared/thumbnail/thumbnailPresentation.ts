import './AppThumbnail.css';

export interface ThumbnailAppearance {
  readonly size?: number;
  readonly radius?: number;
  readonly border?: boolean;
  /** An optional page-coloured cutout around visible image pixels. */
  readonly outline?: 'shape';
  readonly className?: string;
}

export function thumbnailClassName({ border = true, outline, className }: ThumbnailAppearance): string {
  return ['app-thumbnail', (!border || outline === 'shape') && 'app-thumbnail--borderless', outline === 'shape' && 'app-thumbnail--shape-outline', className].filter(Boolean).join(' ');
}

export function thumbnailStyle({ size, radius }: ThumbnailAppearance): Record<string, string> {
  return {
    ...(size === undefined ? {} : { '--thumbnail-size': size + 'px' }),
    ...(radius === undefined ? {} : { '--thumbnail-radius': radius + 'px' }),
  };
}
