import type { Counts, Stats } from "./ipc/bindings";
import { newestFirst, type Photo } from "./library";
import { tr } from "./i18n";

export type Sort = "taken" | "circles" | "underseen";

export const MIN_VIEWS = 20;

export const SORTS: Sort[] = ["taken", "circles", "underseen"];

export function sortLabel(sort: Sort): string {
  if (sort === "circles") return tr("最多圈");
  if (sort === "underseen") return tr("看過多、圈得少");
  return tr("拍攝時間");
}

export function countsById(stats: Stats | null): Map<string, Counts> {
  return new Map((stats?.photos ?? []).map((c) => [c.id, c]));
}

export function sortPhotos(photos: readonly Photo[], sort: Sort, stats: Stats | null): Photo[] {
  const byTime = newestFirst(photos);
  if (sort === "taken" || stats === null) return byTime;
  const counts = countsById(stats);
  if (sort === "circles") {
    const key = (p: Photo) => counts.get(p.id)?.circles ?? -1;
    return byTime.sort((x, y) => key(y) - key(x));
  }
  const seen = byTime.filter((p) => (counts.get(p.id)?.views ?? 0) >= MIN_VIEWS);
  const rest = byTime.filter((p) => (counts.get(p.id)?.views ?? 0) < MIN_VIEWS);
  const ratio = (p: Photo) => {
    const c = counts.get(p.id);
    return c ? c.circles / c.views : 0;
  };
  const views = (p: Photo) => counts.get(p.id)?.views ?? 0;
  seen.sort((x, y) => ratio(x) - ratio(y) || views(y) - views(x));
  return [...seen, ...rest];
}

export function statsLine(c: Counts | undefined): string {
  return tr("看過 {views} · 被圈 {circles}", { views: c?.views ?? 0, circles: c?.circles ?? 0 });
}

export function statsError(e: unknown): string {
  const kind = typeof e === "object" && e !== null && "kind" in e ? String(e.kind) : "";
  switch (kind) {
    case "NoKey": return tr("還沒設定瀏覽數金鑰（設定 → 瀏覽數金鑰）");
    case "NoSite": return tr("site.json 沒有 https 網址，讀不到次數");
    case "Offline": return tr("連不上網站，次數讀不到");
    case "WrongKey": return tr("瀏覽數金鑰和網站的 STATS_KEY 不一樣");
    case "NotConfigured": return tr("網站還沒設 STATS_KEY");
    case "NoDatabase": return tr("網站還沒綁 D1 資料庫");
    case "Server": return tr("網站回了錯誤（{status}）", { status: "status" in (e as object) ? String((e as { status: unknown }).status) : "?" });
    case "BadReply": return tr("網站回的資料看不懂");
    default: return tr("讀不到次數");
  }
}
