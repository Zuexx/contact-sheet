import { readAll, type PagesContext } from '../../src/lib/stats.ts';

export const onRequestGet = (ctx: PagesContext) => readAll(ctx);
