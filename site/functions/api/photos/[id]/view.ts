import { recordView, type PagesContext } from '../../../../src/lib/stats.ts';

export const onRequestPost = (ctx: PagesContext) => recordView(ctx);
