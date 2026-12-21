import { cameraInfo } from './cameras';
import { splitRenders, type Render } from './render';
import { groupSeries, type SeriesEntry } from './series';
import { singlePageIds } from './singles';
import seriesJson from '../data/series.json';

export interface Focus {
  x: number;
  y: number;
}

export interface Photo {
  id: string;
  file: string;
  taken: string;
  width: number;
  height: number;
  sizes: number[];
  placeholder: string;
  color: string;
  make: string;
  model: string;
  lens: string | null;
  focal: number | null;
  focal35: number | null;
  aperture: number | null;
  shutter: string | null;
  iso: number | null;
  ev: number | null;
  title: string;
  caption: string;
  render?: Render;
  focus?: Focus;
  series?: string;
}

const modules = import.meta.glob<Photo>('../data/photos/*.json', { eager: true, import: 'default' });

export const photos: Photo[] = Object.values(modules).sort((a, b) => b.taken.localeCompare(a.taken));
export const { frames, renders } = splitRenders(photos);
const seriesEntries: SeriesEntry[] = seriesJson;
export const seriesList = groupSeries(renders, seriesEntries);
export const singleIds = singlePageIds(frames, seriesList);
const byId = new Map(photos.map((p) => [p.id, p]));

export function getPhoto(id: string): Photo {
  const p = byId.get(id);
  if (!p) throw new Error(`找不到照片 "${id}"，先在 Contact Sheet app 匯入，或檢查 id 是否拼錯`);
  return p;
}

export const camera = (p: Photo) => cameraInfo(p.make, p.model);

export const src = (p: Photo, w = 1280) => {
  const size = p.sizes.find((s) => s >= w) ?? p.sizes.at(-1);
  return `/photos/${p.id}/${size}.webp`;
};

export const srcset = (p: Photo) => p.sizes.map((s) => `/photos/${p.id}/${s}.webp ${s}w`).join(', ');

export function hud(p: Photo): string[] {
  const out: string[] = [];
  const f = p.focal35 ?? p.focal;
  if (f) out.push(`${f}mm`);
  if (p.aperture) out.push(`F${p.aperture}`);
  if (p.shutter) out.push(p.shutter);
  if (p.iso) out.push(`ISO${p.iso}`);
  if (p.ev) out.push(`${p.ev > 0 ? '+' : ''}${Number(p.ev.toFixed(1))}EV`);
  return out;
}

export const fmtDate = (iso: string) => iso.slice(0, 10).replaceAll('-', '.');
