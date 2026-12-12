import { tr } from "./i18n";

export const CHECK_EVERY_MS = 6 * 3600 * 1000;
export const FIRST_CHECK_MS = 5000;
export const CHANGES_HEADING = "· Changes";

const mb = (n: number) => (n / 1048576).toFixed(1);

export function progressText(done: number, total: number | null): string {
  return total
    ? tr("下載中 {done} / {total} MB", { done: mb(done), total: mb(total) })
    : tr("下載中 {done} MB", { done: mb(done) });
}

export function notesList(body: string | null | undefined): string[] {
  if (!body) return [];
  const at = body.indexOf(CHANGES_HEADING);
  const part = at >= 0 ? body.slice(at) : body;
  return part.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim());
}
