import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPosts, coverOf } from '../lib/posts';
import { src } from '../lib/photos';
import { name, tagline } from '../data/site.json';

export async function GET(context: APIContext) {
  const posts = (await getPosts()).filter((p) => !p.data.draft);
  return rss({
    title: name,
    description: tagline,
    site: context.site!,
    items: posts.map((post) => {
      const cover = coverOf(post);
      return {
        title: post.data.title,
        pubDate: post.data.date,
        description: post.data.description,
        link: `/posts/${post.id}/`,
        content: cover ? `<img src="${new URL(src(cover, 1280), context.site)}" alt="" />` : undefined,
      };
    }),
  });
}
