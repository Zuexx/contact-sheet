import { cameraInfo } from './cameras.mjs';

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
}

const modules = import.meta.glob<Photo>('../data/photos/*.json', { eager: true, import: 'default' });

/** 所有照片，新到舊 */
export const photos: Photo[] = Object.values(modules).sort((a, b) => b.taken.localeCompare(a.taken));
const byId = new Map(photos.map((p) => [p.id, p]));

export function getPhoto(id: string): Photo {
  const p = byId.get(id);
  if (!p) throw new Error(`找不到照片 "${id}"，先跑 npm run photos，或檢查 id 是否拼錯`);
  return p;
}

export const camera = (p: Photo) => cameraInfo(p.make, p.model);

export const src = (p: Photo, w = 1280) => {
  const size = p.sizes.find((s) => s >= w) ?? p.sizes.at(-1);
  return `/photos/${p.id}/${size}.webp`;
};

export const srcset = (p: Photo) => p.sizes.map((s) => `/photos/${p.id}/${s}.webp ${s}w`).join(', ');

/** 取景器風格的參數列：28mm  F2.8  1/500  ISO200  +0.3 */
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
