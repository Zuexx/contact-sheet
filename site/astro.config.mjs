// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import rehypePhotos from './src/lib/rehype-photos.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://zuexx.pages.dev',
  trailingSlash: 'always',
  markdown: {
    // ![說明](photo:<id>) → 帶 srcset 與拍攝參數的 <figure>
    processor: unified({ rehypePlugins: [rehypePhotos] }),
  },
});
