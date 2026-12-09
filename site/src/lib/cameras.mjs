import cameraTable from '../data/cameras.json' with { type: 'json' };

/** @type {Record<string, { name: string, slug: string, brand: string }>} */
export const CAMERAS = cameraTable;

const slugify = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unknown';

export function cameraInfo(make = '', model = '') {
  const m = model.trim();
  if (CAMERAS[m]) return { ...CAMERAS[m], known: true };
  const brandRaw = make.trim().split(/[\s,]+/)[0] || '';
  const brand = brandRaw ? brandRaw[0].toUpperCase() + brandRaw.slice(1).toLowerCase() : '';
  const name = m.replace(new RegExp(`^${brandRaw}\\s*`, 'i'), '') || 'Unknown';
  return { name, slug: slugify(`${brand}-${name}`), brand, known: false };
}
