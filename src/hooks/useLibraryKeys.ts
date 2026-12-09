import { useEffect } from "react";
import type { Mode } from "../library";

export interface LibraryKeys {
  mode: Mode;
  enter(): void;
  back(): void;
  step(delta: 1 | -1): void;
  paused: boolean;
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);

export function useLibraryKeys({ mode, enter, back, step, paused }: LibraryKeys) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused) return;
      if (e.key === "Escape" && mode === "single") {
        if (typing(e.target) && e.target instanceof HTMLElement) e.target.blur();
        back();
        return;
      }
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Enter" && mode === "grid") { e.preventDefault(); enter(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, enter, back, step, paused]);
}
