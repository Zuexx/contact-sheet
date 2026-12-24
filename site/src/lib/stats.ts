export const SCHEMA = `CREATE TABLE IF NOT EXISTS counts (
  photo_id TEXT PRIMARY KEY NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  circles INTEGER NOT NULL DEFAULT 0 CHECK (circles >= 0)
) WITHOUT ROWID`;

export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
}

export interface Db {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown[]>;
}

export interface Env {
  DB?: Db;
  STATS_KEY?: string;
  ASSETS: { fetch(url: URL | string): Promise<Response> };
}

export interface PagesContext {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
}

const MIN_KEY = 32;
const DELETE_CHUNK = 100;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|curl|wget|python|httpclient|facebookexternalhit/i;

export const isPhotoId = (s: string) => UUID_V4.test(s);

export const isBot = (ua: string | null) => !ua || BOT.test(ua);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

const noContent = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

class Stop extends Error {
  response: Response;
  constructor(response: Response) {
    super('stop');
    this.response = response;
  }
}

async function siteIds(ctx: PagesContext): Promise<Set<string>> {
  const res = await ctx.env.ASSETS.fetch(new URL('/photo-ids.json', ctx.request.url)).catch(() => null);
  const list: unknown = res?.ok ? await res.json().catch(() => null) : null;
  if (!Array.isArray(list)) throw new Stop(json({ error: 'no-photo-list' }, 503));
  return new Set(list.filter((x): x is string => typeof x === 'string'));
}

async function photoId(ctx: PagesContext): Promise<string> {
  const id = ctx.params.id;
  if (typeof id !== 'string' || !isPhotoId(id)) throw new Stop(json({ error: 'not-found' }, 404));
  if (!(await siteIds(ctx)).has(id)) throw new Stop(json({ error: 'not-found' }, 404));
  return id;
}

function database(ctx: PagesContext): Db {
  if (!ctx.env.DB) throw new Stop(json({ error: 'no-database' }, 503));
  return ctx.env.DB;
}

async function withTable<T>(db: Db, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (!String((e as Error)?.message ?? e).includes('no such table')) throw e;
    await db.prepare(SCHEMA).run();
    return work();
  }
}

async function answer(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Stop) return e.response;
    return json({ error: 'database' }, 503);
  }
}

export function readCircles(ctx: PagesContext): Promise<Response> {
  return answer(async () => {
    const id = await photoId(ctx);
    const db = database(ctx);
    const row = await withTable(db, () => db.prepare('SELECT circles FROM counts WHERE photo_id = ?1').bind(id).first<{ circles: number }>());
    return json({ circles: row?.circles ?? 0 });
  });
}

const ADD_CIRCLE = 'INSERT INTO counts (photo_id, circles) VALUES (?1, 1) ON CONFLICT(photo_id) DO UPDATE SET circles = circles + 1 RETURNING circles';
const REMOVE_CIRCLE = 'UPDATE counts SET circles = MAX(circles - 1, 0) WHERE photo_id = ?1 RETURNING circles';
const ADD_VIEW = 'INSERT INTO counts (photo_id, views) VALUES (?1, 1) ON CONFLICT(photo_id) DO UPDATE SET views = views + 1';

export function circle(ctx: PagesContext, delta: 1 | -1): Promise<Response> {
  return answer(async () => {
    const id = await photoId(ctx);
    const db = database(ctx);
    const sql = delta > 0 ? ADD_CIRCLE : REMOVE_CIRCLE;
    const row = await withTable(db, () => db.prepare(sql).bind(id).first<{ circles: number }>());
    return json({ circles: row?.circles ?? 0 });
  });
}

export function recordView(ctx: PagesContext): Promise<Response> {
  return answer(async () => {
    const id = await photoId(ctx);
    if (isBot(ctx.request.headers.get('User-Agent'))) return noContent();
    const db = database(ctx);
    await withTable(db, () => db.prepare(ADD_VIEW).bind(id).run());
    return noContent();
  });
}

async function sameKey(given: string, expected: string): Promise<boolean> {
  const bytes = new TextEncoder();
  const [a, b] = await Promise.all([given, expected].map((s) => crypto.subtle.digest('SHA-256', bytes.encode(s))));
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function authorize(ctx: PagesContext) {
  const key = ctx.env.STATS_KEY ?? '';
  if (key.length < MIN_KEY) throw new Stop(json({ error: 'not-configured' }, 503));
  const given = /^Bearer (\S+)$/.exec(ctx.request.headers.get('Authorization') ?? '')?.[1] ?? '';
  if (!(await sameKey(given, key))) throw new Stop(json({ error: 'unauthorized' }, 401));
}

interface Row {
  photo_id: string;
  views: number;
  circles: number;
}

export function readAll(ctx: PagesContext): Promise<Response> {
  return answer(async () => {
    await authorize(ctx);
    const db = database(ctx);
    const ids = await siteIds(ctx);
    const { results } = await withTable(db, () => db.prepare('SELECT photo_id, views, circles FROM counts').all<Row>());
    const stale = results.filter((r) => !ids.has(r.photo_id)).map((r) => r.photo_id);
    if (stale.length > 0) {
      const deletes: Statement[] = [];
      for (let i = 0; i < stale.length; i += DELETE_CHUNK) {
        const chunk = stale.slice(i, i + DELETE_CHUNK);
        deletes.push(db.prepare(`DELETE FROM counts WHERE photo_id IN (${chunk.map(() => '?').join(', ')})`).bind(...chunk));
      }
      await db.batch(deletes);
    }
    const photos: Record<string, { views: number; circles: number }> = {};
    for (const r of results) if (ids.has(r.photo_id)) photos[r.photo_id] = { views: r.views, circles: r.circles };
    return json({ photos });
  });
}
