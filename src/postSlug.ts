const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 200;

export const isSlug = (s: string): boolean => s.length <= MAX_SLUG_LENGTH && SLUG.test(s);

export function defaultSlug(today: string, taken: ReadonlySet<string>): string {
  if (!taken.has(today)) return today;
  for (let n = 2; ; n++) {
    const candidate = `${today}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export type SlugProblem = "locked" | "invalid" | "taken";

export function slugProblem(s: string, taken: ReadonlySet<string>, published: boolean): SlugProblem | null {
  if (published) return "locked";
  if (!isSlug(s)) return "invalid";
  if (taken.has(s)) return "taken";
  return null;
}
