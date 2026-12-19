import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditPhotos, webpIsClean, type PhotoFiles } from "./photo-audit.ts";

function chunk(tag: string, data: number[]): number[] {
  const body = [...data, ...(data.length % 2 ? [0] : [])];
  const len = data.length;
  return [...tag].map((c) => c.charCodeAt(0)).concat([len & 255, (len >> 8) & 255, (len >> 16) & 255, len >>> 24], body);
}

function webp(...chunks: number[][]): Uint8Array {
  const payload = [..."WEBP"].map((c) => c.charCodeAt(0)).concat(...chunks);
  const len = payload.length;
  return new Uint8Array([..."RIFF"].map((c) => c.charCodeAt(0)).concat([len & 255, (len >> 8) & 255, (len >> 16) & 255, len >>> 24], payload));
}

const CLEAN = webp(chunk("VP8 ", [1, 2, 3, 4]));
const WITH_EXIF = webp(chunk("VP8X", [0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0]), chunk("VP8 ", [1, 2]), chunk("EXIF", [9, 9, 9]));
const DATA_URL = `data:image/webp;base64,${Buffer.from(CLEAN).toString("base64")}`;

function record(id: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id, file: "R0001201.JPG", taken: "2026-11-30T16:42:10", width: 3000, height: 2000, sizes: [640, 960, 1280],
    placeholder: DATA_URL, color: "#333333", make: "RICOH", model: "RICOH GR III", lens: null, focal: 18.3, focal35: 28,
    aperture: 5.6, shutter: "1/500", iso: 200, ev: null, title: "", caption: "", ...extra,
  });
}

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

function library(over: Partial<PhotoFiles> = {}): PhotoFiles {
  return {
    records: { [`${ID}.json`]: record(ID) },
    images: { [ID]: { "640.webp": CLEAN, "960.webp": CLEAN, "1280.webp": CLEAN } },
    series: null,
    ...over,
  };
}

describe("webpIsClean", () => {
  it("accepts plain lossy, lossless and alpha-only extended files", () => {
    assert.equal(webpIsClean(CLEAN), true);
    assert.equal(webpIsClean(webp(chunk("VP8L", [1, 2, 3]))), true);
    assert.equal(webpIsClean(webp(chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]), chunk("ALPH", [1]), chunk("VP8 ", [1, 2]))), true);
  });

  it("rejects EXIF, XMP and ICC chunks and their VP8X flags", () => {
    assert.equal(webpIsClean(WITH_EXIF), false);
    assert.equal(webpIsClean(webp(chunk("VP8 ", [1, 2]), chunk("XMP ", [1]))), false);
    assert.equal(webpIsClean(webp(chunk("VP8X", [0x20, 0, 0, 0, 0, 0, 0, 0, 0, 0]), chunk("VP8 ", [1, 2]))), false);
  });

  it("rejects files that are not a well-formed WebP", () => {
    assert.equal(webpIsClean(new Uint8Array([0xff, 0xd8, 0xff, 0xe1])), false);
    assert.equal(webpIsClean(CLEAN.slice(0, CLEAN.length - 2)), false);
    assert.equal(webpIsClean(webp()), false);
  });
});

describe("auditPhotos", () => {
  it("passes a library the app wrote", () => {
    assert.deepEqual(auditPhotos(library()), []);
  });

  it("passes an empty library", () => {
    assert.deepEqual(auditPhotos({ records: {}, images: {}, series: null }), []);
  });

  it("flags an image carrying metadata", () => {
    const problems = auditPhotos(library({ images: { [ID]: { "640.webp": CLEAN, "960.webp": CLEAN, "1280.webp": WITH_EXIF } } }));
    assert.deepEqual(problems, [`${ID}/1280.webp: not a clean WebP`]);
  });

  it("flags a placeholder carrying metadata", () => {
    const bad = `data:image/webp;base64,${Buffer.from(WITH_EXIF).toString("base64")}`;
    const problems = auditPhotos(library({ records: { [`${ID}.json`]: record(ID, { placeholder: bad }) } }));
    assert.deepEqual(problems, [`${ID}.json: placeholder is not a clean WebP`]);
  });

  it("passes a render with only its tool and prompt", () => {
    const records = { [`${ID}.json`]: record(ID, { make: "ComfyUI", model: "", render: { tool: "ComfyUI", prompt: "a tower\nin fog" } }) };
    assert.deepEqual(auditPhotos(library({ records })), []);
  });

  it("flags a render carrying anything but its tool and prompt", () => {
    const cases: [unknown, string][] = [
      [{ tool: "ComfyUI", prompt: "x", workflow: {} }, "render has unknown field workflow"],
      [{ tool: "ComfyUI", prompt: "" }, "render prompt is empty"],
      [{ tool: "ComfyUI", prompt: "   " }, "render prompt is empty"],
      [{ tool: "ComfyUI" }, "render prompt is empty"],
      [{ tool: "Midjourney", prompt: "x" }, "render tool is Midjourney"],
      ["a tower", "render is not an object"],
      [null, "render is not an object"],
    ];
    for (const [render, problem] of cases) {
      const records = { [`${ID}.json`]: record(ID, { render }) };
      assert.deepEqual(auditPhotos(library({ records })), [`${ID}.json: ${problem}`], JSON.stringify(render));
    }
  });

  it("flags fields the site does not know, such as GPS", () => {
    const problems = auditPhotos(library({ records: { [`${ID}.json`]: record(ID, { gps: [35.6, 139.7] }) } }));
    assert.deepEqual(problems, [`${ID}.json: unknown field gps`]);
  });

  it("flags missing fields and unreadable JSON", () => {
    const { caption: _caption, ...rest } = JSON.parse(record(ID)) as Record<string, unknown>;
    assert.deepEqual(auditPhotos(library({ records: { [`${ID}.json`]: JSON.stringify(rest) } })), [`${ID}.json: missing field caption`]);
    assert.deepEqual(auditPhotos(library({ records: { [`${ID}.json`]: "{" } })), [`${ID}.json: not JSON`]);
  });

  it("flags a record whose id does not match its file name", () => {
    const problems = auditPhotos(library({ records: { [`${ID}.json`]: record("b2e4c6a8-1f3d-4e5a-9b7c-0d2f4a6c8e10") } }));
    assert.deepEqual(problems, [`${ID}.json: id is b2e4c6a8-1f3d-4e5a-9b7c-0d2f4a6c8e10`]);
  });

  it("flags images without a record, records without images, and stray files", () => {
    assert.deepEqual(auditPhotos(library({ records: {} })), [`${ID}/: no record`]);
    assert.deepEqual(auditPhotos(library({ images: {} })), [`${ID}.json: no images`]);
    assert.deepEqual(auditPhotos(library({ images: { [ID]: { "640.webp": CLEAN, "960.webp": CLEAN } } })), [`${ID}/1280.webp: missing`]);
    assert.deepEqual(auditPhotos(library({ images: { [ID]: { "640.webp": CLEAN, "960.webp": CLEAN, "1280.webp": CLEAN, "IMG_0001.JPG": CLEAN } } })), [
      `${ID}/IMG_0001.JPG: not a published size`,
    ]);
  });

  it("passes a focus point inside the photo", () => {
    for (const focus of [{ x: 0, y: 0 }, { x: 50, y: 20 }, { x: 100, y: 100 }]) {
      const records = { [`${ID}.json`]: record(ID, { focus }) };
      assert.deepEqual(auditPhotos(library({ records })), [], JSON.stringify(focus));
    }
  });

  it("flags a focus that is not two whole percents", () => {
    const cases: [unknown, string][] = [
      [{ x: 101, y: 0 }, "focus x is 101"],
      [{ x: 50, y: -1 }, "focus y is -1"],
      [{ x: 12.5, y: 0 }, "focus x is 12.5"],
      [{ x: "50", y: 0 }, "focus x is 50"],
      [{ x: 50 }, "focus y is undefined"],
      [{ x: 50, y: 20, note: "face" }, "focus has unknown field note"],
      ["50% 20%", "focus is not an object"],
      [null, "focus is not an object"],
    ];
    for (const [focus, problem] of cases) {
      const records = { [`${ID}.json`]: record(ID, { focus }) };
      assert.deepEqual(auditPhotos(library({ records })), [`${ID}.json: ${problem}`], JSON.stringify(focus));
    }
  });
});

describe("auditPhotos series", () => {
  const RENDER = { make: "ComfyUI", model: "", render: { tool: "ComfyUI", prompt: "a tower" } };
  const TAIWAN = JSON.stringify([{ slug: "taiwan", name: "台灣各縣市" }]);
  const withSeries = (extra: Record<string, unknown>, series: string | null = TAIWAN) =>
    auditPhotos(library({ records: { [`${ID}.json`]: record(ID, extra) }, series }));

  it("passes a render in a listed series and a list with a cover", () => {
    assert.deepEqual(withSeries({ ...RENDER, series: "taiwan" }), []);
    assert.deepEqual(withSeries(RENDER, JSON.stringify([{ slug: "taiwan", name: "台灣", cover: ID }, { slug: "tokyo-2", name: "Tokyo" }])), []);
    assert.deepEqual(withSeries(RENDER, "[]"), []);
  });

  it("flags a series on something that is not a render", () => {
    assert.deepEqual(withSeries({ series: "taiwan" }), [`${ID}.json: series on a photo that is not a render`]);
  });

  it("flags a series that is missing or not a string", () => {
    assert.deepEqual(withSeries({ ...RENDER, series: "tokyo" }), [`${ID}.json: series tokyo is not in series.json`]);
    assert.deepEqual(withSeries({ ...RENDER, series: 3 }), [`${ID}.json: series is not a string`]);
    assert.deepEqual(withSeries({ ...RENDER, series: "taiwan" }, null), [`${ID}.json: series taiwan is not in series.json`]);
  });

  it("flags a series list in the wrong shape", () => {
    const cases: [string, string][] = [
      ["{", "series.json: not JSON"],
      [JSON.stringify({ slug: "taiwan", name: "x" }), "series.json: not an array"],
      [JSON.stringify(["taiwan"]), "series.json: entry 0 is not an object"],
      [JSON.stringify([{ slug: "taiwan", name: "x", note: "y" }]), "series.json: taiwan has unknown field note"],
      [JSON.stringify([{ slug: "Taiwan", name: "x" }]), "series.json: slug Taiwan is not a-z0-9-"],
      [JSON.stringify([{ slug: "a--b", name: "x" }]), "series.json: slug a--b is not a-z0-9-"],
      [JSON.stringify([{ slug: 7, name: "x" }]), "series.json: slug 7 is not a-z0-9-"],
      [JSON.stringify([{ slug: "unknown", name: "x" }]), "series.json: slug unknown is reserved"],
      [JSON.stringify([{ slug: "taiwan", name: "x" }, { slug: "taiwan", name: "y" }]), "series.json: slug taiwan is listed twice"],
      [JSON.stringify([{ slug: "taiwan", name: "  " }]), "series.json: taiwan has an empty name"],
      [JSON.stringify([{ slug: "taiwan" }]), "series.json: taiwan has an empty name"],
      [JSON.stringify([{ slug: "taiwan", name: "x", cover: 12 }]), "series.json: taiwan cover is not a string"],
    ];
    for (const [text, problem] of cases) assert.deepEqual(withSeries(RENDER, text), [problem], text);
  });
});
