import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppSpec } from "./harness.ts";

export type AppCtx = Record<never, never>;

export const app: AppSpec<AppCtx> = {
  name: "contact-sheet",
  storageLang: "contact-sheet.lang",
  fakesKey: "contact-sheet.e2e.fakes",
  tmpRoot: join(tmpdir(), "contact-sheet-e2e"),
  extend: () => ({}),
};
