import type { PhotoRecord_Serialize } from "./ipc/bindings";

export type Photo = PhotoRecord_Serialize;

export type Mode = "grid" | "single" | "posts";
export interface View { mode: Mode; current: string | null; post: string | null }
export type Row = { kind: "day"; date: string } | { kind: "cells"; ids: string[] };

export const WARN_AT = 3000;
export const DAY_ROW_HEIGHT = 32;
export const MIN_CELL = 150;
export const CELL_GAP = 14;
export const LARGE_SIZE_ABOVE = 1280;

export function newestFirst(photos: readonly Photo[]): Photo[] {
  return [...photos].sort((x, y) => y.taken.localeCompare(x.taken) || y.id.localeCompare(x.id));
}

const dayOf = (p: Photo) => p.taken.slice(0, 10);

export function layoutRows(photos: readonly Photo[], columns: number): Row[] {
  const per = Math.max(1, Math.floor(columns));
  const rows: Row[] = [];
  let day: string | null = null;
  let cells: string[] = [];
  const flush = () => {
    if (cells.length > 0) rows.push({ kind: "cells", ids: cells });
    cells = [];
  };
  for (const p of newestFirst(photos)) {
    if (dayOf(p) !== day) {
      flush();
      day = dayOf(p);
      rows.push({ kind: "day", date: day });
    }
    cells.push(p.id);
    if (cells.length === per) flush();
  }
  flush();
  return rows;
}

export function layoutFlat(photos: readonly Photo[], columns: number): Row[] {
  const per = Math.max(1, Math.floor(columns));
  const rows: Row[] = [];
  for (let i = 0; i < photos.length; i += per) rows.push({ kind: "cells", ids: photos.slice(i, i + per).map((p) => p.id) });
  return rows;
}

export function rowOf(rows: readonly Row[], id: string): number {
  return rows.findIndex((r) => r.kind === "cells" && r.ids.includes(id));
}

export function select(view: View, id: string): View {
  return { ...view, current: id };
}

export function enterSingle(view: View): View {
  return view.current === null ? view : { ...view, mode: "single" };
}

export function backToGrid(view: View): View {
  return { ...view, mode: "grid" };
}

export function neighbor(order: readonly string[], current: string | null, delta: 1 | -1): string | null {
  if (order.length === 0) return null;
  const at = current === null ? -1 : order.indexOf(current);
  if (at === -1) return order[0];
  return order[Math.min(order.length - 1, Math.max(0, at + delta))];
}

export function nearLimit(count: number): boolean {
  return count >= WARN_AT;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}

export function exposure(p: Photo): string {
  return [
    p.focal === null ? null : `${p.focal}mm`,
    p.aperture === null ? null : `f/${p.aperture}`,
    p.shutter,
    p.iso === null ? null : `ISO${p.iso}`,
  ].filter((s) => s !== null && s !== "").join(" ");
}

export function takenLabel(p: Photo): string {
  return p.taken.slice(0, 16).replace("T", " ");
}

export function photoSyntax(id: string): string {
  return `![](photo:${id})`;
}

export function singleSize(viewportWidth: number): 1280 | 2048 {
  return viewportWidth > LARGE_SIZE_ABOVE ? 2048 : 1280;
}

export function columnsFor(width: number): number {
  return Math.max(1, Math.floor((width + CELL_GAP) / (MIN_CELL + CELL_GAP)));
}

export interface Visible { first: number; last: number; tops: number[]; total: number }

export function visibleRows(rows: readonly Row[], rowHeight: number, scrollTop: number, viewport: number, overscan: number): Visible {
  const tops: number[] = [];
  let y = 0;
  for (const r of rows) {
    tops.push(y);
    y += r.kind === "day" ? DAY_ROW_HEIGHT : rowHeight;
  }
  const bottom = scrollTop + viewport;
  let first = 0;
  while (first < rows.length - 1 && tops[first + 1] <= scrollTop) first++;
  let last = first;
  while (last < rows.length - 1 && tops[last + 1] < bottom) last++;
  return {
    first: Math.max(0, first - overscan),
    last: Math.min(rows.length - 1, last + overscan),
    tops,
    total: y,
  };
}

export interface Range { first: number; last: number }

export function visibleRange(count: number, itemSize: number, scroll: number, viewport: number, overscan: number): Range {
  if (count === 0 || viewport <= 0 || itemSize <= 0) return { first: 0, last: -1 };
  const first = Math.min(count - 1, Math.floor(Math.max(0, scroll) / itemSize));
  const last = Math.min(count - 1, Math.floor((Math.max(0, scroll) + viewport - 1) / itemSize));
  return { first: Math.max(0, first - overscan), last: Math.min(count - 1, last + overscan) };
}
