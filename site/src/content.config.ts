import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    description: z.string().optional(),
    cover: z.string().optional(),
    photos: z.array(z.string()).default([]),
    font: z.enum(['serif', 'kai', 'iansui']).optional(),
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts };
