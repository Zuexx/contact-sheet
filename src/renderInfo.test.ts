import { describe, expect, it } from "vitest";
import type { PhotoRecord_Serialize as PhotoRecord } from "./ipc/bindings";
import { cameraLine, cellCamera, isRender } from "./renderInfo";

const frame: PhotoRecord = {
  id: "f", file: "R0001.JPG", taken: "2026-11-30T16:42:10", width: 6000, height: 4000, sizes: [640], placeholder: "", color: "#333",
  make: "RICOH", model: "GR III", lens: null, focal: 18.3, focal35: 28, aperture: 2.8, shutter: "1/250", iso: 200, ev: null,
  title: "", caption: "",
};
const render: PhotoRecord = {
  ...frame, id: "r", file: "ComfyUI_00001_.png", width: 1024, height: 1536, make: "ComfyUI", model: "",
  focal: null, focal35: null, aperture: null, shutter: null, iso: null, render: { tool: "ComfyUI", prompt: "a tower" },
};

describe("renderInfo", () => {
  it("knows a render by its render field", () => {
    expect(isRender(render)).toBe(true);
    expect(isRender(frame)).toBe(false);
    expect(isRender({ ...frame, make: "ComfyUI" })).toBe(false);
  });

  it("labels grid cells with the tool instead of an empty model", () => {
    expect(cellCamera(render)).toBe("ComfyUI");
    expect(cellCamera(frame)).toBe("GR III");
  });

  it("shows the tool and size in the info line", () => {
    expect(cameraLine(render)).toBe("ComfyUI · 1024×1536");
    expect(cameraLine(frame)).toBe("GR III · 18.3mm f/2.8 1/250 ISO200");
    expect(cameraLine({ ...frame, focal: null, aperture: null, shutter: null, iso: null })).toBe("GR III");
  });
});
