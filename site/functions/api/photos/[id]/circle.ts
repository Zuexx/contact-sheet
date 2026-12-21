import { circle, type PagesContext } from '../../../../src/lib/stats.ts';

export const onRequestPost = (ctx: PagesContext) => circle(ctx, 1);
export const onRequestDelete = (ctx: PagesContext) => circle(ctx, -1);
