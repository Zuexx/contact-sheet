import cameraTable from '../data/cameras.json' with { type: 'json' };

export interface KnownCamera {
  name: string;
  slug: string;
  brand: string;
}

export const CAMERAS: Record<string, KnownCamera> = cameraTable;

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unknown';

export function cameraInfo(make = '', model = '') {
  const m = model.trim();
  const known = CAMERAS[m];
  if (known) return { ...known, known: true };
  const brandRaw = make.trim().split(/[\s,]+/)[0] || '';
  const brand = brandRaw ? brandRaw[0].toUpperCase() + brandRaw.slice(1).toLowerCase() : '';
  const name = m.replace(new RegExp(`^${brandRaw}\\s*`, 'i'), '') || 'Unknown';
  return { name, slug: slugify(`${brand}-${name}`), brand, known: false };
}
