import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { circle, isBot, isPhotoId, readAll, readCircles, recordView, SCHEMA, type Db, type Env, type PagesContext, type Statement } from "./stats.ts";

const A = "0743aff7-d1be-4bf6-85e5-8475fdeed4ad";
const B = "210372c1-3f23-42d8-aa34-533fbbd968b3";
const GONE = "2373957d-2b01-4554-a293-883fdaacb90e";
const KEY = "k".repeat(43);
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

interface Fake extends Db {
  sql: DatabaseSync;
  prepared: string[];
  batches: number[];
}

function fakeDb(): Fake {
  const sql = new DatabaseSync(":memory:");
  const prepared: string[] = [];
  const batches: number[] = [];
  const statement = (text: string, values: unknown[] = []): Statement & { exec(): unknown } => ({
    bind: (...v: unknown[]) => statement(text, v),
    first: async <T>() => (sql.prepare(text).get(...(values as never[])) ?? null) as T | null,
    run: async () => sql.prepare(text).run(...(values as never[])),
    all: async <T>() => ({ results: sql.prepare(text).all(...(values as never[])) as T[] }),
    exec: () => sql.prepare(text).run(...(values as never[])),
  });
  return {
    sql,
    prepared,
    batches,
    prepare(text: string) {
      prepared.push(text);
      return statement(text);
    },
    async batch(list: Statement[]) {
      batches.push(list.length);
      sql.exec("BEGIN");
      try {
        const out = list.map((s) => (s as Statement & { exec(): unknown }).exec());
        sql.exec("COMMIT");
        return out;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

function assets(ids: string[]): Env["ASSETS"] {
  return {
    fetch: async (url: URL | string) =>
      new URL(url).pathname === "/photo-ids.json" ? new Response(JSON.stringify(ids)) : new Response("not found", { status: 404 }),
  };
}

interface Opts {
  db?: Db | null;
  key?: string;
  ids?: string[];
  method?: string;
  headers?: Record<string, string>;
  id?: string | string[];
}

function ctx(path: string, o: Opts = {}): PagesContext {
  const env: Env = { ASSETS: assets(o.ids ?? [A, B]) };
  if (o.db !== null) env.DB = o.db ?? fakeDb();
  if (o.key !== undefined) env.STATS_KEY = o.key;
  const request = new Request(`https://zuexx.pages.dev${path}`, { method: o.method ?? "GET", headers: { "User-Agent": BROWSER, ...o.headers } });
  return { request, env, params: o.id === undefined ? {} : { id: o.id } };
}

const at = (db: Fake, id: string) => db.sql.prepare("SELECT views, circles FROM counts WHERE photo_id = ?").get(id) as { views: number; circles: number } | undefined;
const rows = (db: Fake) => (db.sql.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'counts'").get() as { n: number }).n === 0 ? 0 : (db.sql.prepare("SELECT count(*) AS n FROM counts").get() as { n: number }).n;
const body = async (r: Response) => JSON.parse(await r.text());

describe("ids and bots", () => {
  it("takes only lowercase UUID v4 ids", () => {
    assert.ok(isPhotoId(A));
    for (const bad of [A.toUpperCase(), `${A}/x`, "../x", "", `${A} `, "0743aff7-d1be-1bf6-85e5-8475fdeed4ad"]) assert.equal(isPhotoId(bad), false, bad);
  });

  it("calls an empty or tool-like user agent a bot", () => {
    assert.equal(isBot(BROWSER), false);
    for (const ua of [null, "", "Googlebot/2.1", "curl/8.4.0", "python-requests/2.31", "Mozilla/5.0 HeadlessChrome/120", "facebookexternalhit/1.1", "Slackbot-LinkExpanding"]) assert.equal(isBot(ua), true, String(ua));
  });
});

describe("circles", () => {
  it("creates the table on the first request and never again", async () => {
    const db = fakeDb();
    assert.equal((await circle(ctx(`/api/photos/${A}/circle/`, { db, id: A, method: "POST" }), 1)).status, 200);
    await circle(ctx(`/api/photos/${A}/circle/`, { db, id: A, method: "POST" }), 1);
    await readCircles(ctx(`/api/photos/${A}/`, { db, id: A }));
    assert.equal(db.prepared.filter((s) => s.includes("CREATE")).length, 1);
  });

  it("counts up, down, and never below zero", async () => {
    const db = fakeDb();
    const hit = async (delta: 1 | -1) => (await body(await circle(ctx(`/api/photos/${A}/circle/`, { db, id: A, method: delta > 0 ? "POST" : "DELETE" }), delta))).circles;
    assert.deepEqual([await hit(1), await hit(1), await hit(-1), await hit(-1), await hit(-1)], [1, 2, 1, 0, 0]);
    assert.equal(at(db, A)?.circles, 0);
  });

  it("removing a circle that was never there adds no row", async () => {
    const db = fakeDb();
    const r = await circle(ctx(`/api/photos/${A}/circle/`, { db, id: A, method: "DELETE" }), -1);
    assert.deepEqual([r.status, await body(r)], [200, { circles: 0 }]);
    assert.equal(rows(db), 0);
  });

  it("reads zero for a photo nobody circled and shows no views", async () => {
    const db = fakeDb();
    await recordView(ctx(`/api/photos/${A}/view/`, { db, id: A, method: "POST" }));
    const r = await readCircles(ctx(`/api/photos/${A}/`, { db, id: A }));
    assert.deepEqual(await body(r), { circles: 0 });
    assert.equal(r.headers.get("Cache-Control"), "no-store");
  });
});

describe("views", () => {
  it("adds a view without touching circles and returns no number", async () => {
    const db = fakeDb();
    await circle(ctx(`/api/photos/${A}/circle/`, { db, id: A, method: "POST" }), 1);
    const r = await recordView(ctx(`/api/photos/${A}/view/`, { db, id: A, method: "POST" }));
    assert.deepEqual([r.status, await r.text()], [204, ""]);
    assert.deepEqual({ ...at(db, A) }, { views: 1, circles: 1 });
  });

  it("answers bots but writes nothing", async () => {
    const db = fakeDb();
    for (const ua of ["Googlebot/2.1", ""]) {
      const r = await recordView(ctx(`/api/photos/${A}/view/`, { db, id: A, method: "POST", headers: { "User-Agent": ua } }));
      assert.equal(r.status, 204);
    }
    assert.equal(rows(db), 0);
  });
});

describe("ids that are not on the site", () => {
  it("404s and writes nothing", async () => {
    const db = fakeDb();
    for (const id of [A.toUpperCase(), `${A}/x`, "../x", "", GONE, [A, "x"]]) {
      const c = ctx("/api/photos/x/", { db, id, method: "POST" });
      assert.equal((await circle(c, 1)).status, 404, String(id));
      assert.equal((await circle(c, -1)).status, 404, String(id));
      assert.equal((await recordView(c)).status, 404, String(id));
      assert.equal((await readCircles(c)).status, 404, String(id));
    }
    assert.equal(rows(db), 0);
  });

  it("503s when the id list can't be read", async () => {
    const c = ctx(`/api/photos/${A}/`, { id: A });
    c.env.ASSETS = { fetch: async () => new Response("", { status: 500 }) };
    assert.equal((await readCircles(c)).status, 503);
  });
});

describe("the private read", () => {
  const read = (o: Opts) => readAll(ctx("/api/stats/", { key: KEY, ...o }));

  it("401s without the right key", async () => {
    for (const auth of [undefined, `Basic ${KEY}`, "Bearer wrong", `Bearer ${KEY.slice(1)}`, `Bearer ${KEY}k`, `bearer ${KEY}`, KEY]) {
      const r = await read({ headers: auth === undefined ? {} : { Authorization: auth } });
      assert.equal(r.status, 401, String(auth));
    }
  });

  it("503s instead of opening up when the site has no key", async () => {
    for (const key of [undefined, "", "short"]) {
      const c = ctx("/api/stats/", { headers: { Authorization: `Bearer ${key ?? ""}` } });
      if (key !== undefined) c.env.STATS_KEY = key;
      const r = await readAll(c);
      assert.deepEqual([r.status, await body(r)], [503, { error: "not-configured" }]);
    }
  });

  it("returns every count and drops rows for photos no longer on the site", async () => {
    const db = fakeDb();
    db.sql.exec(SCHEMA);
    db.sql.prepare("INSERT INTO counts VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)").run(A, 12, 3, B, 1, 0, GONE, 9, 9);
    const r = await read({ db, headers: { Authorization: `Bearer ${KEY}` } });
    assert.deepEqual([r.status, await body(r)], [200, { photos: { [A]: { views: 12, circles: 3 }, [B]: { views: 1, circles: 0 } } }]);
    assert.equal(at(db, GONE), undefined);
    assert.equal(rows(db), 2);
  });

  it("drops 250 stale rows in one batch", async () => {
    const db = fakeDb();
    db.sql.exec(SCHEMA);
    const insert = db.sql.prepare("INSERT INTO counts (photo_id, views) VALUES (?, 1)");
    for (let i = 0; i < 250; i++) insert.run(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    insert.run(A);
    const r = await read({ db, headers: { Authorization: `Bearer ${KEY}` } });
    assert.equal(r.status, 200);
    assert.equal(rows(db), 1);
    assert.deepEqual(db.batches, [3]);
  });

  it("works on an empty database", async () => {
    const r = await read({ headers: { Authorization: `Bearer ${KEY}` } });
    assert.deepEqual([r.status, await body(r)], [200, { photos: {} }]);
  });
});

describe("when the database is missing or failing", () => {
  it("503s without a DB binding", async () => {
    const r = await circle(ctx(`/api/photos/${A}/circle/`, { db: null, id: A, method: "POST" }), 1);
    assert.deepEqual([r.status, await body(r)], [503, { error: "no-database" }]);
    const s = await readAll(ctx("/api/stats/", { db: null, key: KEY, headers: { Authorization: `Bearer ${KEY}` } }));
    assert.deepEqual([s.status, await body(s)], [503, { error: "no-database" }]);
  });

  it("503s instead of throwing when D1 fails", async () => {
    const broken: Db = {
      prepare: () => { throw new Error("D1_ERROR: daily limit exceeded"); },
      batch: async () => { throw new Error("D1_ERROR"); },
    };
    const c = (m: string) => ctx(`/api/photos/${A}/`, { db: broken, id: A, method: m, key: KEY, headers: { Authorization: `Bearer ${KEY}` } });
    for (const r of [await readCircles(c("GET")), await circle(c("POST"), 1), await circle(c("DELETE"), -1), await recordView(c("POST")), await readAll(c("GET"))]) assert.equal(r.status, 503);
  });
});

describe("visitor data", () => {
  it("sets no cookie and stores only id, views and circles", async () => {
    const db = fakeDb();
    const responses = [
      await circle(ctx(`/api/photos/${A}/circle/`, { db, id: A, method: "POST" }), 1),
      await recordView(ctx(`/api/photos/${A}/view/`, { db, id: A, method: "POST" })),
      await readCircles(ctx(`/api/photos/${A}/`, { db, id: A })),
      await readAll(ctx("/api/stats/", { db, key: KEY, headers: { Authorization: `Bearer ${KEY}` } })),
    ];
    for (const r of responses) assert.equal(r.headers.get("Set-Cookie"), null);
    const cols = (db.sql.prepare("SELECT name FROM pragma_table_info('counts')").all() as { name: string }[]).map((c) => c.name);
    assert.deepEqual(cols, ["photo_id", "views", "circles"]);
  });
});
