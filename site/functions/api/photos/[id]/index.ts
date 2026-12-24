import { readCircles, type PagesContext } from '../../../../src/lib/stats.ts';

export const onRequestGet = (ctx: PagesContext) => readCircles(ctx);
