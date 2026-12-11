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

const woff2Only = {
  name: 'woff2-only',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/@fontsource\/[^?]+\.css/.test(id)) return null;
    return code.replace(/,\s*url\([^)]+\.woff\)\s*format\('woff'\)/g, '');
  },
};

const markdownWithPhotoFigures = unified({ rehypePlugins: [rehypePhotos] });

export default defineConfig({
  site: siteInfo.url,
  integrations: [commitStamp],
  trailingSlash: 'always',
  vite: { plugins: [woff2Only] },
  markdown: {
    processor: markdownWithPhotoFigures,
  },
});
