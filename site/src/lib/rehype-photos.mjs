// 讓 Markdown 可以寫 ![說明文字](photo:<id>)，輸出成帶 srcset 與拍攝參數的 <figure>。
import fs from 'node:fs';
import path from 'node:path';
import { cameraInfo } from './cameras.mjs';

const DATA = path.resolve('src/data/photos');

function load(id) {
  const file = path.join(DATA, `${id}.json`);
  if (!fs.existsSync(file)) throw new Error(`Markdown 引用了不存在的照片 photo:${id}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const h = (tagName, properties = {}, children = []) => ({ type: 'element', tagName, properties, children });
const t = (value) => ({ type: 'text', value });

function figure(id, alt) {
  const p = load(id);
  const cam = cameraInfo(p.make, p.model);
  const largest = p.sizes.at(-1);
  const params = [
    (p.focal35 ?? p.focal) && `${p.focal35 ?? p.focal}mm`,
    p.aperture && `F${p.aperture}`,
    p.shutter,
    p.iso && `ISO${p.iso}`,
  ].filter(Boolean);
  const portrait = p.height > p.width;

  return h('figure', { className: ['frame', portrait ? 'is-portrait' : 'is-landscape'] }, [
    h('a', { href: `/photos/${p.id}/`, className: ['frame-link'] }, [
      h('img', {
        src: `/photos/${p.id}/${largest >= 1280 ? 1280 : largest}.webp`,
        srcSet: p.sizes.map((s) => `/photos/${p.id}/${s}.webp ${s}w`).join(', '),
        sizes: portrait ? '(min-width: 900px) 60vw, 100vw' : '(min-width: 1200px) 1100px, 100vw',
        width: p.width,
        height: p.height,
        alt: alt || p.title || '',
        loading: 'lazy',
        decoding: 'async',
        style: `background:${p.color} url(${p.placeholder}) center/cover`,
      }),
    ]),
    h('figcaption', {}, [
      h('span', { className: ['hud'] }, [
        h('b', {}, [t(cam.name)]),
        ...params.map((x) => h('span', {}, [t(x)])),
      ]),
      ...(alt ? [h('span', { className: ['cap'] }, [t(alt)])] : []),
    ]),
  ]);
}

const PHOTO = /^photo:([\w-]+)$/;
const isPhotoImg = (n) => n.type === 'element' && n.tagName === 'img' && PHOTO.test(n.properties?.src ?? '');
const isBlank = (n) => n.type === 'text' && !n.value.trim();

function transform(node) {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => {
    // 單獨一行的圖片：Markdown 會包成 <p>，整個換掉（<figure> 不能放在 <p> 裡）
    if (
      child.type === 'element' &&
      child.tagName === 'p' &&
      child.children.some(isPhotoImg) &&
      child.children.every((c) => isPhotoImg(c) || isBlank(c) || (c.type === 'element' && c.tagName === 'br'))
    ) {
      return child.children.filter(isPhotoImg).map((img) => figure(img.properties.src.match(PHOTO)[1], img.properties.alt));
    }
    if (isPhotoImg(child)) return [figure(child.properties.src.match(PHOTO)[1], child.properties.alt)];
    transform(child);
    return [child];
  });
}

export default function rehypePhotos() {
  return (tree) => transform(tree);
}
