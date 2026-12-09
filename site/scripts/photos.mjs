#!/usr/bin/env node
// 照片處理：inbox/ 的原圖 → public/photos/<id>/{640,1280,2048}.webp + src/data/photos/<id>.json
//
// - 依 EXIF 方向轉正，輸出 sRGB WebP
// - 不寫入任何 metadata（GPS、序號等全部移除），拍攝參數另存 JSON
// - 處理完的原圖移到 inbox/done/，重跑不會重複處理
//
// 用法：npm run photos            處理 inbox/
//       npm run photos -- <dir>   處理指定資料夾（不搬移原檔）

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import exifr from 'exifr';
import { cameraInfo } from '../src/lib/cameras.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_IMG = path.join(ROOT, 'public', 'photos');
const OUT_DATA = path.join(ROOT, 'src', 'data', 'photos');
const SIZES = [640, 1280, 2048];
const QUALITY = 82;
const EXTS = new Set(['.jpg', '.jpeg', '.tif', '.tiff', '.png', '.webp']);

const argDir = process.argv[2];
const SRC = path.resolve(argDir ?? path.join(ROOT, 'inbox'));
const moveWhenDone = !argDir;

const pad = (n) => String(n).padStart(2, '0');
// exifr 以本機時區解讀 DateTimeOriginal，所以用本機 getter 還原相機上的時間
const localStamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

function shutter(t) {
  if (!t) return null;
  if (t >= 0.3) return `${Number(t.toFixed(1))}s`;
  return `1/${Math.round(1 / t)}`;
}

async function processOne(file) {
  const base = path.parse(file).name;
  const exif = (await exifr.parse(file, { gps: false, xmp: false, icc: false, iptc: false })) ?? {};
  const taken = exif.DateTimeOriginal ?? exif.CreateDate ?? (await fs.stat(file)).mtime;
  const stamp = localStamp(taken instanceof Date ? taken : new Date(taken));
  const id = `${stamp.slice(0, 10).replaceAll('-', '')}-${stamp.slice(11).replaceAll(':', '')}-${base.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;

  const jsonPath = path.join(OUT_DATA, `${id}.json`);
  if (await fs.stat(jsonPath).catch(() => null)) return { id, skipped: true };

  // 同一條 pipeline clone 出各尺寸，避免中途重新編碼造成二次壓縮
  const src = sharp(file, { failOn: 'none' }).rotate().toColorspace('srgb');
  const meta = await sharp(file).metadata();
  const swap = (meta.orientation ?? 1) >= 5;
  const width = swap ? meta.height : meta.width;
  const height = swap ? meta.width : meta.height;
  const oriented = src; // 下方以 .clone() 使用

  const dir = path.join(OUT_IMG, id);
  await fs.mkdir(dir, { recursive: true });
  const sizes = [];
  for (const w of SIZES) {
    const longEdge = Math.max(width, height);
    if (w > longEdge && sizes.length) break;
    const out = await oriented
      .clone()
      .resize({ width: w, height: w, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toFile(path.join(dir, `${w}.webp`));
    sizes.push({ w, width: out.width, height: out.height });
  }

  const small = await oriented.clone().resize(64, 64, { fit: 'inside' }).png().toBuffer();
  const tiny = await sharp(small).resize(24, 24, { fit: 'inside' }).webp({ quality: 40 }).toBuffer();
  const { dominant } = await sharp(small).stats();

  const make = exif.Make ?? '';
  const model = exif.Model ?? '';
  const data = {
    id,
    file: path.basename(file),
    taken: stamp,
    width,
    height,
    sizes: sizes.map((s) => s.w),
    placeholder: `data:image/webp;base64,${tiny.toString('base64')}`,
    color: `rgb(${dominant.r} ${dominant.g} ${dominant.b})`,
    make,
    model,
    lens: exif.LensModel ?? null,
    focal: exif.FocalLength ? Math.round(exif.FocalLength * 10) / 10 : null,
    focal35: exif.FocalLengthIn35mmFormat ?? null,
    aperture: exif.FNumber ?? null,
    shutter: shutter(exif.ExposureTime),
    iso: exif.ISO ?? null,
    ev: exif.ExposureCompensation ?? null,
    title: '',
    caption: '',
  };
  await fs.mkdir(OUT_DATA, { recursive: true });
  await fs.writeFile(jsonPath, JSON.stringify(data, null, 2) + '\n');
  return { id, data };
}

const entries = await fs.readdir(SRC, { withFileTypes: true }).catch(() => []);
const files = entries
  .filter((e) => e.isFile() && EXTS.has(path.extname(e.name).toLowerCase()))
  .map((e) => path.join(SRC, e.name))
  .sort();

if (!files.length) {
  console.log(`沒有照片：${path.relative(ROOT, SRC) || SRC}`);
  process.exit(0);
}

const unknown = new Set();
const added = [];
for (const f of files) {
  try {
    const r = await processOne(f);
    if (r.skipped) console.log(`·  ${r.id}  (已存在，略過)`);
    else {
      const cam = cameraInfo(r.data.make, r.data.model);
      if (!cam.known && r.data.model) unknown.add(`'${r.data.model}'  (Make: ${r.data.make})`);
      console.log(`✓  ${r.id}  ${cam.name}`);
      added.push(r.data);
    }
    if (moveWhenDone) {
      const done = path.join(SRC, 'done');
      await fs.mkdir(done, { recursive: true });
      await fs.rename(f, path.join(done, path.basename(f)));
    }
  } catch (err) {
    console.error(`✗  ${path.basename(f)}: ${err.message}`);
    process.exitCode = 1;
  }
}

if (added.length) {
  console.log('\n貼進文章用：\n');
  for (const p of added.sort((a, b) => a.taken.localeCompare(b.taken))) console.log(`![](photo:${p.id})\n`);
}

if (unknown.size) {
  console.log('\n以下機型尚未列在 src/data/cameras.json，可以補上顯示名稱：');
  for (const u of unknown) console.log(`   ${u}`);
}
