import { exposure, type Photo } from "./library";
import type { Render } from "./ipc/bindings";

export const isRender = (p: Photo): p is Photo & { render: Render } => p.render !== undefined;

export const cellCamera = (p: Photo) => (isRender(p) ? p.render.tool : p.model);

export function cameraLine(p: Photo): string {
  if (isRender(p)) return `${p.render.tool} · ${p.width}×${p.height}`;
  return [p.model, exposure(p)].filter((s) => s !== "").join(" · ");
}
