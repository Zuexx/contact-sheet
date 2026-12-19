import type { Candidate, Series_Serialize } from "./ipc/bindings";
import type { Choices } from "./importPlan";
import type { Photo } from "./library";
import { isSlug } from "./postSlug";
import { isRender } from "./renderInfo";

export type Series = Series_Serialize;

export const UNKNOWN = "unknown";

export type SeriesProblem = "invalid" | "reserved" | "taken" | "locked";

export function seriesSlugProblem(slug: string, taken: readonly string[], published: readonly string[], current?: string): SeriesProblem | null {
  if (current !== undefined && slug === current) return null;
  if (current !== undefined && published.includes(current)) return "locked";
  if (!isSlug(slug)) return "invalid";
  if (slug === UNKNOWN) return "reserved";
  if (taken.includes(slug)) return "taken";
  return null;
}

export interface MenuItem {
  slug: string | null;
  label: string;
  count: number;
}

export function seriesMenu(series: readonly Series[], photos: readonly Photo[], current: string | null): MenuItem[] {
  const counts = new Map<string | null, number>();
  for (const p of photos) {
    if (!isRender(p)) continue;
    const key = p.series ?? null;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const listed = current === null || series.some((s) => s.slug === current) ? series : [...series, { slug: current, name: current }];
  const named = listed
    .map((s) => ({ slug: s.slug, label: s.name, count: counts.get(s.slug) ?? 0 }))
    .filter((m) => m.count > 0 || m.slug === current)
    .sort((a, b) => a.label.localeCompare(b.label) || a.slug.localeCompare(b.slug));
  return [...named, { slug: null, label: "Unknown", count: counts.get(null) ?? 0 }];
}

export function isCover(series: readonly Series[], photo: Photo): boolean {
  return photo.series !== undefined && series.some((s) => s.slug === photo.series && s.cover === photo.id);
}

export function batchHasRenders(candidates: readonly Candidate[], choices: Choices): boolean {
  return candidates.some((c) => {
    switch (c.kind) {
      case "New": return c.render && choices[c.source] !== "skip";
      case "Duplicate": return c.render && choices[c.source] === "replace";
      case "DuplicateInBatch":
      case "Unsupported": return false;
      default: {
        const _exhaustive: never = c;
        return _exhaustive;
      }
    }
  });
}

export interface SeriesBook {
  list: Series[];
  published: string[];
  error: string | null;
  saved(list: Series[]): void;
  renamed(list: Series[], from: string, to: string): void;
}

export const slugsOf = (list: readonly Series[]) => list.map((s) => s.slug);

export function moveSeries<P extends Photo>(photos: P[], from: string, to: string): { photos: P[]; ids: string[] } {
  if (from === to) return { photos, ids: [] };
  const ids = photos.filter((p) => p.series === from).map((p) => p.id);
  return { photos: photos.map((p) => (p.series === from ? { ...p, series: to } : p)), ids };
}
