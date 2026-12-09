import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "./app.ts";

export const FIXTURES = ["warm", "slate", "amber", "moss", "dusk", "sand"] as const;
export type Fixture = (typeof FIXTURES)[number];

export interface FakePhoto {
  id: string;
  taken: string;
  fixture: Fixture;
  title?: string;
  caption?: string;
  model?: string;
  published?: boolean;
}

const FIXTURE_DIR = join(import.meta.dirname, "fixtures", "photos");
const PROJECT = join(import.meta.dirname, "..");
const SIZE: Record<Fixture, [number, number]> = {
  warm: [3000, 2000], slate: [3000, 2000], amber: [3000, 2000], moss: [3000, 2000], dusk: [2000, 3000], sand: [3000, 2000],
};

const git = (dir: string, ...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });

export const dataFile = (repo: string, id: string) => join(repo, "site", "src", "data", "photos", `${id}.json`);

export function readRecord(repo: string, id: string): { title: string; caption: string } {
  return JSON.parse(readFileSync(dataFile(repo, id), "utf8")) as { title: string; caption: string };
}

function record(p: FakePhoto) {
  const [width, height] = SIZE[p.fixture];
  return {
    id: p.id, file: `${p.id.split("-")[2] || "photo"}.jpg`, taken: p.taken, width, height, sizes: [640, 1280, 2048],
    placeholder: "", color: "#333333", make: "RICOH", model: p.model ?? "GR III", lens: null,
    focal: 18.3, focal35: 28, aperture: 5.6, shutter: "1/500", iso: 200, ev: null,
    title: p.title ?? "", caption: p.caption ?? "",
  };
}

export function makeRepo(photos: readonly FakePhoto[]): string {
  mkdirSync(app.tmpRoot, { recursive: true });
  const repo = mkdtempSync(join(app.tmpRoot, "repo-"));
  const data = join(repo, "site", "src", "data", "photos");
  const images = join(repo, "site", "public", "photos");
  mkdirSync(data, { recursive: true });
  mkdirSync(images, { recursive: true });
  mkdirSync(join(repo, "site", "src", "content", "posts"), { recursive: true });
  writeFileSync(join(repo, "README.md"), "e2e\n");
  cpSync(join(PROJECT, "site", "src", "data", "cameras.json"), join(repo, "site", "src", "data", "cameras.json"));
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.email", "e2e@example.com");
  git(repo, "config", "user.name", "e2e");
  git(repo, "config", "commit.gpgsign", "false");
  const write = (p: FakePhoto) => {
    cpSync(join(FIXTURE_DIR, p.fixture), join(images, p.id), { recursive: true });
    writeFileSync(dataFile(repo, p.id), `${JSON.stringify(record(p), null, 2)}\n`);
  };
  photos.filter((p) => p.published !== false).forEach(write);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "fixtures");
  photos.filter((p) => p.published === false).forEach(write);
  return repo;
}

export function sixPhotos(): FakePhoto[] {
  return [
    { id: "20261130-164210-r0001201", taken: "2026-11-30T16:42:10", fixture: "warm", title: "南京三條巷口", published: false },
    { id: "20261130-165502-r0001208", taken: "2026-11-30T16:55:02", fixture: "slate", published: false },
    { id: "20261128-093012-dsc04411", taken: "2026-11-28T09:30:12", fixture: "moss", model: "ILCE-7CM2", title: "霧裡的稜線", caption: "天亮前出發，到山頂時霧還沒散。" },
    { id: "20261128-101533-dsc04430", taken: "2026-11-28T10:15:33", fixture: "sand", model: "ILCE-7CM2" },
    { id: "20261121-183305-dji0042", taken: "2026-11-21T18:33:05", fixture: "dusk", model: "FC8482", title: "河口黃昏" },
    { id: "20261115-142211-r0000981", taken: "2026-11-15T14:22:11", fixture: "amber" },
  ];
}

export function manyPhotos(count: number): FakePhoto[] {
  const start = Date.UTC(2026, 10, 30, 18, 0, 0);
  return Array.from({ length: count }, (_, i) => {
    const t = new Date(start - i * 37 * 60 * 1000).toISOString().slice(0, 19);
    const id = `${t.slice(0, 10).replaceAll("-", "")}-${t.slice(11).replaceAll(":", "")}-r${String(i).padStart(7, "0")}`;
    return { id, taken: t, fixture: FIXTURES[i % FIXTURES.length] };
  });
}

export function makeOriginals(): string {
  mkdirSync(app.tmpRoot, { recursive: true });
  const dir = mkdtempSync(join(app.tmpRoot, "originals-"));
  execFileSync("cargo", ["run", "-q", "--manifest-path", join(PROJECT, "src-tauri", "Cargo.toml"), "--features", "bridge", "--example", "make-fixtures", "--", dir], { stdio: "inherit" });
  return dir;
}

export function addOrigin(repo: string): string {
  const origin = mkdtempSync(join(app.tmpRoot, "origin-"));
  git(origin, "init", "-q", "--bare", "-b", "main");
  git(repo, "remote", "add", "origin", origin);
  git(repo, "push", "-q", "origin", "main");
  git(repo, "fetch", "-q", "origin");
  return origin;
}

export function setOrigin(repo: string, url: string) {
  git(repo, "remote", "set-url", "origin", url);
}

export function refOf(dir: string, ref: string): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--verify", "-q", ref], { cwd: dir, stdio: "pipe" }).toString().trim();
  } catch {
    return null;
  }
}

export function commitOutsideContent(repo: string, subject: string) {
  writeFileSync(join(repo, "notes.txt"), `${subject}\n`);
  git(repo, "add", "notes.txt");
  git(repo, "commit", "-q", "-m", subject);
}
