export const UNKNOWN = "unknown";
export const SERIES_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface SeriesEntry {
  slug: string;
  name: string;
  cover?: string;
}

export interface Group<T> {
  slug: string;
  name: string;
  cover: T;
  list: T[];
}

interface Grouped {
  id: string;
  taken: string;
  series?: string;
}

const newestFirst = (a: Grouped, b: Grouped) => b.taken.localeCompare(a.taken);

function groupOf<T extends Grouped>(slug: string, name: string, list: T[], cover?: string): { newest: T; group: Group<T> } | null {
  const sorted = [...list].sort(newestFirst);
  const newest = sorted[0];
  if (newest === undefined) return null;
  return { newest, group: { slug, name, list: sorted, cover: sorted.find((p) => p.id === cover) ?? newest } };
}

export function groupSeries<T extends Grouped>(renders: readonly T[], entries: readonly SeriesEntry[]): Group<T>[] {
  const named = entries
    .map((e) => groupOf(e.slug, e.name, renders.filter((p) => p.series === e.slug), e.cover))
    .filter((g) => g !== null)
    .sort((a, b) => newestFirst(a.newest, b.newest))
    .map((g) => g.group);
  const unknown = groupOf(UNKNOWN, "Unknown", renders.filter((p) => p.series === undefined));
  return unknown ? [...named, unknown.group] : named;
}

const day = (taken: string) => taken.slice(0, 10).replaceAll("-", ".");

export function dateRange(list: readonly { taken: string }[]): string {
  const days = list.map((p) => day(p.taken)).sort();
  const first = days[0] ?? "";
  const last = days.at(-1) ?? "";
  return first === last ? first : `${first} – ${last}`;
}
