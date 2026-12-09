import fs from 'node:fs';
import path from 'node:path';
import type { Element, ElementContent, Properties, Root, RootContent, Text } from 'hast';
import { cameraInfo } from './cameras';
import type { Photo } from './photos';

const DATA = path.resolve('src/data/photos');

function load(id: string): Photo {
  const file = path.join(DATA, `${id}.json`);
  if (!fs.existsSync(file)) throw new Error(`Markdown 引用了不存在的照片 photo:${id}`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const h = (tagName: string, properties: Properties = {}, children: ElementContent[] = []): Element => ({
  type: 'element',
  tagName,
  properties,
  children,
});
const t = (value: string): Text => ({ type: 'text', value });

function photoFigure(id: string, alt: string): Element {
  const p = load(id);
  const cam = cameraInfo(p.make, p.model);
  const largest = p.sizes.at(-1) ?? 0;
  const params = [
    (p.focal35 ?? p.focal) && `${p.focal35 ?? p.focal}mm`,
    p.aperture && `F${p.aperture}`,
    p.shutter,
    p.iso && `ISO${p.iso}`,
  ].filter((x): x is string => Boolean(x));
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
      h('span', { className: ['hud'] }, [h('b', {}, [t(cam.name)]), ...params.map((x) => h('span', {}, [t(x)]))]),
      ...(alt ? [h('span', { className: ['cap'] }, [t(alt)])] : []),
    ]),
  ]);
}

const PHOTO_SRC = /^photo:([\w-]+)$/;

type PhotoImg = Element & { properties: { src: string; alt?: string } };

const isPhotoImg = (n: RootContent): n is PhotoImg =>
  n.type === 'element' && n.tagName === 'img' && PHOTO_SRC.test(String(n.properties.src ?? ''));
const isBlankText = (n: RootContent) => n.type === 'text' && !n.value.trim();
const isLineBreak = (n: RootContent) => n.type === 'element' && n.tagName === 'br';

const isParagraphOfOnlyPhotos = (n: RootContent): n is Element =>
  n.type === 'element' &&
  n.tagName === 'p' &&
  n.children.some(isPhotoImg) &&
  n.children.every((c) => isPhotoImg(c) || isBlankText(c) || isLineBreak(c));

const figureFor = (img: PhotoImg) => photoFigure(PHOTO_SRC.exec(img.properties.src)?.[1] ?? '', String(img.properties.alt ?? ''));

function replacePhotoImages(node: Root | RootContent) {
  if (!('children' in node)) return;
  node.children = node.children.flatMap((child: RootContent): RootContent[] => {
    if (isParagraphOfOnlyPhotos(child)) return child.children.filter(isPhotoImg).map(figureFor);
    if (isPhotoImg(child)) return [figureFor(child)];
    replacePhotoImages(child);
    return [child];
  }) as typeof node.children;
}

export default function rehypePhotos() {
  return (tree: Root) => replacePhotoImages(tree);
}
