import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { app } from "./app.ts";
import { tempDirs } from "./temp-dirs.ts";

export const FIXTURES = ["warm", "slate", "amber", "moss", "dusk", "sand"] as const;
export type Fixture = (typeof FIXTURES)[number];

export interface FakePhoto {
  id: string;
  file: string;
  taken: string;
  fixture: Fixture;
  title?: string;
  caption?: string;
  model?: string;
  published?: boolean;
  prompt?: string;
  series?: string;
}

const FIXTURE_DIR = join(import.meta.dirname, "fixtures", "photos");
const PROJECT = join(import.meta.dirname, "..");
const SIZE: Record<Fixture, [number, number]> = {
  warm: [3000, 2000], slate: [3000, 2000], amber: [3000, 2000], moss: [3000, 2000], dusk: [2000, 3000], sand: [3000, 2000],
};

const tempDir = tempDirs((clean) => process.on("exit", clean));

export function emptyDir(prefix: string): string {
  mkdirSync(app.tmpRoot, { recursive: true });
  return tempDir(join(basename(app.tmpRoot), prefix));
}

const git = (dir: string, ...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });

export const dataFile = (repo: string, id: string) => join(repo, "site", "src", "data", "photos", `${id}.json`);

type StoredRecord = { title: string; caption: string; width: number; height: number; make: string; lens: string | null; focus?: { x: number; y: number }; series?: string };

export function readRecord(repo: string, id: string): StoredRecord {
  return JSON.parse(readFileSync(dataFile(repo, id), "utf8")) as StoredRecord;
}

function idsOfFile(repo: string, file: string): string[] {
  const dir = join(repo, "site", "src", "data", "photos");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as { id: string; file: string })
    .filter((r) => r.file === file)
    .map((r) => r.id);
}

export function wasImported(repo: string, file: string): boolean {
  return idsOfFile(repo, file).length > 0;
}

export function idOfFile(repo: string, file: string): string {
  const ids = idsOfFile(repo, file);
  if (ids.length !== 1) throw new Error(`${file}: expected one imported photo, found ${ids.length}`);
  return ids[0];
}

const fakeId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function record(p: FakePhoto) {
  const [width, height] = SIZE[p.fixture];
  return {
    id: p.id, file: p.file, taken: p.taken, width, height, sizes: [640, 960, 1280, 2048],
    placeholder: "", color: "#333333", make: "RICOH", model: p.model ?? "GR III", lens: null,
    focal: 18.3, focal35: 28, aperture: 5.6, shutter: "1/500", iso: 200, ev: null,
    title: p.title ?? "", caption: p.caption ?? "",
    ...(p.prompt === undefined ? {} : { make: "ComfyUI", model: "", focal: null, focal35: null, aperture: null, shutter: null, iso: null, render: { tool: "ComfyUI", prompt: p.prompt } }),
    ...(p.series === undefined ? {} : { series: p.series }),
  };
}

export interface FakeSeries {
  slug: string;
  name: string;
  cover?: string;
}

export const seriesFile = (repo: string) => join(repo, "site", "src", "data", "series.json");

export function writeSeries(repo: string, list: readonly FakeSeries[]) {
  writeFileSync(seriesFile(repo), `${JSON.stringify(list, null, 2)}\n`);
}

export function readSeries(repo: string): FakeSeries[] {
  return JSON.parse(readFileSync(seriesFile(repo), "utf8")) as FakeSeries[];
}

export function makeRepo(photos: readonly FakePhoto[]): string {
  const repo = emptyDir("repo-");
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
    { id: "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b", file: "R0001201.JPG", taken: "2026-11-30T16:42:10", fixture: "warm", title: "南京三條巷口", published: false },
    { id: "b2e4c6a8-1f3d-4e5a-9b7c-0d2f4a6c8e10", file: "R0001208.JPG", taken: "2026-11-30T16:55:02", fixture: "slate", published: false },
    { id: "3a9d7c5e-2b4f-4d6a-8c1e-5f7a9b3d1c2e", file: "DSC04411.JPG", taken: "2026-11-28T09:30:12", fixture: "moss", model: "ILCE-7CM2", title: "霧裡的稜線", caption: "天亮前出發，到山頂時霧還沒散。" },
    { id: "e7c1a5b3-9d2f-4a8c-b6e4-1f3a5c7e9b0d", file: "DSC04430.JPG", taken: "2026-11-28T10:15:33", fixture: "sand", model: "ILCE-7CM2" },
    { id: "0d8b6f4a-2c1e-4b9d-a7f5-3e1c9b7d5a2f", file: "DJI_0042.JPG", taken: "2026-11-21T18:33:05", fixture: "dusk", model: "FC8482", title: "河口黃昏" },
    { id: "9c7e5a3b-1d0f-4e2c-8b6a-4f2d0e8c6a1b", file: "R0000981.JPG", taken: "2026-11-15T14:22:11", fixture: "amber" },
  ];
}

export function manyPhotos(count: number): FakePhoto[] {
  const start = Date.UTC(2026, 10, 30, 18, 0, 0);
  return Array.from({ length: count }, (_, i) => {
    const t = new Date(start - i * 37 * 60 * 1000).toISOString().slice(0, 19);
    return { id: fakeId(i), file: `R${String(i).padStart(7, "0")}.JPG`, taken: t, fixture: FIXTURES[i % FIXTURES.length] };
  });
}

export function makeOriginals(): string {
  const dir = emptyDir("originals-");
  execFileSync("cargo", ["run", "-q", "--manifest-path", join(PROJECT, "src-tauri", "Cargo.toml"), "--features", "bridge", "--example", "make-fixtures", "--", dir], { stdio: "inherit" });
  return dir;
}

export function addOrigin(repo: string): string {
  const origin = emptyDir("origin-");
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

export const postFile = (repo: string, name: string) => join(repo, "site", "src", "content", "posts", `${name}.md`);

export function writePost(repo: string, name: string, text: string) {
  writeFileSync(postFile(repo, name), text);
}

export function commitAll(repo: string, subject: string) {
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", subject);
}

export function pushMain(repo: string) {
  git(repo, "push", "-q", "origin", "main");
  git(repo, "fetch", "-q", "origin");
}
