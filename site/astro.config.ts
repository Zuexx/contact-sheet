import { defineConfig } from 'astro/config';
import type { AstroIntegration } from 'astro';
import { unified } from '@astrojs/markdown-remark';
import rehypePhotos from './src/lib/rehype-photos';
import { writeFileSync } from 'node:fs';
import siteInfo from './src/data/site.json' with { type: 'json' };

const commitStamp: AstroIntegration = {
  name: 'commit-stamp',
  hooks: {
    'astro:build:done': ({ dir }) => {
      writeFileSync(new URL('version.txt', dir), `${process.env.CF_PAGES_COMMIT_SHA ?? ''}\n`);
    },
  },
};

const markdownWithPhotoFigures = unified({ rehypePlugins: [rehypePhotos] });

export default defineConfig({
  site: siteInfo.url,
  integrations: [commitStamp],
  trailingSlash: 'always',
  markdown: {
    processor: markdownWithPhotoFigures,
  },
});
