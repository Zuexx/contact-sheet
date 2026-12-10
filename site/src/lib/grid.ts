export const GRID_LARGEST = 960;

export function gridSrcset(p: { id: string; sizes: readonly number[] }): string {
  return p.sizes
    .filter((s) => s <= GRID_LARGEST)
    .map((s) => `/photos/${p.id}/${s}.webp ${s}w`)
    .join(', ');
}
