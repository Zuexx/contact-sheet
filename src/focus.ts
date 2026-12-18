import type { Focus } from "./ipc/bindings";

export const DEFAULT_FOCUS: Focus = { x: 50, y: 20 };

const CELL_RATIO = 3 / 2;

interface Box { left: number; top: number; width: number; height: number }

const percent = (offset: number, size: number) => Math.round(Math.min(Math.max(offset / size, 0), 1) * 100);

export function focusAt(box: Box, clientX: number, clientY: number): Focus {
  if (box.width <= 0 || box.height <= 0) return DEFAULT_FOCUS;
  return { x: percent(clientX - box.left, box.width), y: percent(clientY - box.top, box.height) };
}

export const objectPosition = (focus: Focus | undefined) => {
  const f = focus ?? DEFAULT_FOCUS;
  return `${f.x}% ${f.y}%`;
};

export const showsWholePhoto = (p: { width: number; height: number }) => Math.abs(p.width / p.height - CELL_RATIO) < 0.005;
