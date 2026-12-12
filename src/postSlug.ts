const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 200;

export const isSlug = (s: string): boolean => s.length <= MAX_SLUG_LENGTH && SLUG.test(s);

export const tidySlugInput = (s: string): string => s.toLowerCase().replace(/[\s_]+/g, "-");

export function defaultSlug(today: string, taken: ReadonlySet<string>): string {
  if (!taken.has(today)) return today;
  for (let n = 2; ; n++) {
    const candidate = `${today}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

const DATE_SLUG = /^(\d{4}-\d{2}-\d{2})(?:-\d+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}/;

export function followDate(slug: string, date: string, taken: ReadonlySet<string>): string | null {
  const auto = DATE_SLUG.exec(slug);
  const day = DAY.exec(date)?.[0];
  if (auto === null || day === undefined || auto[1] === day) return null;
  return defaultSlug(day, taken);
}

export type SlugProblem = "locked" | "invalid" | "taken";

export function slugProblem(s: string, taken: ReadonlySet<string>, published: boolean): SlugProblem | null {
  if (published) return "locked";
  if (!isSlug(s)) return "invalid";
  if (taken.has(s)) return "taken";
  return null;
}
