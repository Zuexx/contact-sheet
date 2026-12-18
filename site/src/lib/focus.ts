import type { Photo } from './photos.ts';

export const DEFAULT_FOCUS = { x: 50, y: 20 } as const;

export function focusPosition(photo: Pick<Photo, 'focus'>): string {
  const { x, y } = photo.focus ?? DEFAULT_FOCUS;
  return `${x}% ${y}%`;
}
