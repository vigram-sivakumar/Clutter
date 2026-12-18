import type { UnsplashCover } from '@clutter/core';

export type UnsplashPhoto = UnsplashCover & { thumbnail: string };
export type UnsplashOrientation = 'landscape' | 'portrait' | 'squarish';
export type UnsplashList = (
  input: { action: 'editorial'; page: number } |
    { action: 'search'; query: string; page: number; orientation: UnsplashOrientation },
  signal?: AbortSignal
) => Promise<UnsplashPhoto[]>;
