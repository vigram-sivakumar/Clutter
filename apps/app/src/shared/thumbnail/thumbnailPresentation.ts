import './AppThumbnail.css';

export interface ThumbnailAppearance {
  readonly size?: number;
  readonly radius?: number;
  readonly border?: boolean;
  readonly className?: string;
}

export function thumbnailClassName({ border = true, className }: ThumbnailAppearance): string {
  return ['app-thumbnail', !border && 'app-thumbnail--borderless', className].filter(Boolean).join(' ');
}

export function thumbnailStyle({ size, radius }: ThumbnailAppearance): Record<string, string> {
  return {
    ...(size === undefined ? {} : { '--thumbnail-size': size + 'px' }),
    ...(radius === undefined ? {} : { '--thumbnail-radius': radius + 'px' }),
  };
}
