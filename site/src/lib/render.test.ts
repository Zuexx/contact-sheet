import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cameraName, isRender, pageOf, renderLine, splitRenders } from "./render.ts";

const frame = { id: "f1", make: "RICOH IMAGING COMPANY, LTD.", model: "RICOH GR III", width: 6000, height: 4000 };
const render = { id: "r1", make: "ComfyUI", model: "", width: 1024, height: 1536, render: { tool: "ComfyUI" as const, prompt: "a tower" } };

describe("renders", () => {
  it("knows a render by its render field, not its make", () => {
    assert.equal(isRender(render), true);
    assert.equal(isRender(frame), false);
    assert.equal(isRender({ ...frame, make: "ComfyUI" }), false);
  });

  it("links each kind to its own page", () => {
    assert.equal(pageOf(frame), "/photos/f1/");
    assert.equal(pageOf(render), "/renders/r1/");
  });

  it("shows the tool and size instead of camera settings", () => {
    assert.equal(renderLine(render), "ComfyUI · 1024×1536");
    assert.equal(cameraName(render), "ComfyUI");
    assert.equal(cameraName(frame), "GR III");
  });

  it("splits a newest-first list into frames and renders, keeping order", () => {
    const older = { ...frame, id: "f0" };
    const { frames, renders } = splitRenders([render, frame, { ...render, id: "r0" }, older]);
    assert.deepEqual(frames.map((p) => p.id), ["f1", "f0"]);
    assert.deepEqual(renders.map((p) => p.id), ["r1", "r0"]);
  });
});
