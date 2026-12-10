export const LANDSCAPE_PLACEMENTS = ["below-left", "below-right", "overlay"] as const;
export const PORTRAIT_PLACEMENTS = ["aside-right", "aside-left", "overlay"] as const;

export type Placement = (typeof LANDSCAPE_PLACEMENTS)[number] | (typeof PORTRAIT_PLACEMENTS)[number];

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function placementFor(p: { id: string; width: number; height: number }): Placement {
  const choices = p.height > p.width ? PORTRAIT_PLACEMENTS : LANDSCAPE_PLACEMENTS;
  return choices[fnv1a(p.id) % choices.length] ?? choices[0];
}
