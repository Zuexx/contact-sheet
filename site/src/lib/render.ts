import { cameraInfo } from './cameras.ts';

export interface Render {
  tool: 'ComfyUI';
  prompt: string;
}

interface Shot {
  id: string;
  make: string;
  model: string;
  width: number;
  height: number;
  render?: Render;
}

export const isRender = (p: Shot): p is Shot & { render: Render } => p.render != null;

export const pageOf = (p: Shot) => (isRender(p) ? `/renders/${p.id}/` : `/photos/${p.id}/`);

export const renderLine = (p: Shot) => `${p.render?.tool ?? 'ComfyUI'} · ${p.width}×${p.height}`;

export const cameraName = (p: Shot) => (isRender(p) ? p.render.tool : cameraInfo(p.make, p.model).name);

export function splitRenders<T extends Shot>(list: readonly T[]): { frames: T[]; renders: T[] } {
  return { frames: list.filter((p) => !isRender(p)), renders: list.filter(isRender) };
}
