import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppSpec } from "./harness.ts";

export interface AppCtx {
  openRepo(path: string): Promise<void>;
}

export const app: AppSpec<AppCtx> = {
  name: "contact-sheet",
  storageLang: "contact-sheet.lang",
  fakesKey: "contact-sheet.e2e.fakes",
  tmpRoot: join(tmpdir(), "contact-sheet-e2e"),
  extend: (base) => ({
    openRepo: async (path) => {
      await base.s.exec(`return window.__TAURI_INTERNALS__.invoke("choose_repo", { path: arguments[0] });`, path);
      await base.reset();
      await base.s.wait(".toolbar .count");
    },
  }),
};
