import './AppThumbnail.css';

export interface ThumbnailAppearance {
  readonly size?: number;
  readonly radius?: number;
  readonly className?: string;
}

export function thumbnailClassName({ className }: ThumbnailAppearance): string {
  return ['app-thumbnail', className].filter(Boolean).join(' ');
}

export function thumbnailStyle({ size, radius }: ThumbnailAppearance): Record<string, string> {
  return {
    ...(size === undefined ? {} : { '--thumbnail-size': size + 'px' }),
    ...(radius === undefined ? {} : { '--thumbnail-radius': radius + 'px' }),
  };
}
