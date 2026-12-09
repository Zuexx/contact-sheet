// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import rehypePhotos from './src/lib/rehype-photos.mjs';
import { writeFileSync } from 'node:fs';
import siteInfo from './src/data/site.json' with { type: 'json' };

/** @type {import('astro').AstroIntegration} */
const commitStamp = {
  name: 'commit-stamp',
  hooks: {
    'astro:build:done': ({ dir }) => {
      writeFileSync(new URL('version.txt', dir), `${process.env.CF_PAGES_COMMIT_SHA ?? ''}\n`);
    },
  },
};

// https://astro.build/config
export default defineConfig({
  site: siteInfo.url,
  integrations: [commitStamp],
  trailingSlash: 'always',
  markdown: {
    // ![說明](photo:<id>) → 帶 srcset 與拍攝參數的 <figure>
    processor: unified({ rehypePlugins: [rehypePhotos] }),
  },
});
