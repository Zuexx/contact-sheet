// 相機對照表：EXIF 的 Model 字串 → 網站上顯示的名稱。
// 照片 JSON 裡存的是原始 make/model，所以改這裡不需要重新處理照片。
// `npm run photos` 遇到沒對照到的機型會印出提示，把它加進來即可。

/** @type {Record<string, { name: string, slug: string, brand: string }>} */
export const CAMERAS = {
  // Ricoh
  'RICOH GR III': { name: 'GR III', slug: 'gr3', brand: 'Ricoh' },
  'RICOH GR IIIx': { name: 'GR IIIx', slug: 'gr3x', brand: 'Ricoh' },
  'RICOH GR IV': { name: 'GR IV', slug: 'gr4', brand: 'Ricoh' },
  'GR DIGITAL IV': { name: 'GR Digital IV', slug: 'grd4', brand: 'Ricoh' },
  GXR: { name: 'GXR', slug: 'gxr', brand: 'Ricoh' },
  // Canon
  'Canon EOS 5D Mark II': { name: '5D Mark II', slug: '5d2', brand: 'Canon' },
  'Canon EOS R5 Mark II': { name: 'R5 Mark II', slug: 'r5m2', brand: 'Canon' },
  'Canon EOS R5m2': { name: 'R5 Mark II', slug: 'r5m2', brand: 'Canon' },
  // DJI：空拍機與 Pocket 的 Model 通常是代號（例如 FC8482），
  // 第一次匯入時腳本會印出代號，再補到這裡。
};

const slugify = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unknown';

/** 由 EXIF make/model 取得顯示資訊，對照不到時給合理的預設值 */
export function cameraInfo(make = '', model = '') {
  const m = model.trim();
  if (CAMERAS[m]) return { ...CAMERAS[m], known: true };
  const brandRaw = make.trim().split(/[\s,]+/)[0] || '';
  const brand = brandRaw ? brandRaw[0].toUpperCase() + brandRaw.slice(1).toLowerCase() : '';
  const name = m.replace(new RegExp(`^${brandRaw}\\s*`, 'i'), '') || 'Unknown';
  return { name, slug: slugify(`${brand}-${name}`), brand, known: false };
}
