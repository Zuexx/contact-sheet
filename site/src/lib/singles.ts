interface WithId {
  id: string;
}

export function singlePageIds(frames: readonly WithId[], groups: readonly { list: readonly WithId[] }[]): string[] {
  const ids = new Set([...frames, ...groups.flatMap((g) => g.list)].map((p) => p.id));
  return [...ids].sort();
}
