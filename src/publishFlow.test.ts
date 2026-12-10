import { describe, expect, it } from "vitest";
import type { Change, Progress, PublishState } from "./ipc/bindings";
import { fileLines, polls, transition, type Event, type Phase } from "./publishFlow";

const state = (over: Partial<PublishState> = {}): PublishState => ({ branch: "main", changes: [], outside: [], unpushed: [], blocked: [], remote: { kind: "NotPushed" }, ...over });
const progress = (remote: Progress["remote"], checks: Progress["checks"]): Event => ({ kind: "progress", progress: { remote, checks } });
const pushed = { kind: "Pushed", sha: "abc" } as const;
const merged = { kind: "Merged", sha: "abc" } as const;

describe("transition：計畫裡的表格，一列一個案例", () => {
  const rows: [Phase, Event, Phase][] = [
    ["idle", { kind: "start" }, "committing"],
    ["committing", { kind: "committed" }, "pushing"],
    ["committing", { kind: "commitFailed" }, "idle"],
    ["pushing", { kind: "pushed" }, "waitingCi"],
    ["pushing", { kind: "pushFailed" }, "pushFailed"],
    ["pushFailed", { kind: "retry" }, "pushing"],
    ["waitingCi", progress(pushed, { kind: "Failed", url: "u" }), "ciFailed"],
    ["waitingCi", progress(merged, { kind: "Pending" }), "merged"],
    ["merged", progress(merged, { kind: "Passed" }), "live"],
    ["idle", { kind: "open", state: state({ unpushed: ["新增 1 張照片"] }) }, "pushFailed"],
    ["idle", { kind: "open", state: state({ remote: pushed }) }, "waitingCi"],
  ];
  it.each(rows)("%s + %o → %s", (from, event, to) => {
    expect(transition(from, event)).toBe(to);
  });
});

describe("transition：表格以外的情況不動", () => {
  it("等 CI 時還沒結果、或看不到 CI", () => {
    expect(transition("waitingCi", progress(pushed, { kind: "Pending" }))).toBe("waitingCi");
    expect(transition("waitingCi", progress(pushed, { kind: "Unknown" }))).toBe("waitingCi");
  });
  it("已合併、還沒上線", () => {
    expect(transition("merged", progress(merged, { kind: "Pending" }))).toBe("merged");
  });
  it("CI 沒過後，有人修好合併了也接得上", () => {
    expect(transition("ciFailed", progress(merged, { kind: "Pending" }))).toBe("merged");
  });
  it("開視窗時沒有待 push 也沒有在等的", () => {
    expect(transition("idle", { kind: "open", state: state({ remote: merged }) })).toBe("idle");
  });
  it("正在看進度時開視窗不倒退（本機的 origin 還沒更新）", () => {
    expect(transition("merged", { kind: "open", state: state({ remote: pushed }) })).toBe("merged");
    expect(transition("ciFailed", { kind: "open", state: state({ remote: pushed }) })).toBe("ciFailed");
  });
  it("正在提交或 push 時開視窗不打斷", () => {
    expect(transition("pushing", { kind: "open", state: state({ remote: pushed }) })).toBe("pushing");
  });
  it("上線後再發布從頭來", () => {
    expect(transition("live", { kind: "start" })).toBe("committing");
  });
  it("不相干的事件不動", () => {
    expect(transition("idle", { kind: "pushed" })).toBe("idle");
    expect(transition("live", progress(pushed, { kind: "Pending" }))).toBe("live");
  });
});

describe("transition：審查發現（.decisions/audit-publish.md）", () => {
  const notPushed = { kind: "NotPushed" } as const;
  it("本機 main 有程式 commit 時不說成 push 失敗", () => {
    expect(transition("idle", { kind: "open", state: state({ blocked: ["local code change"] }) })).toBe("idle");
    expect(transition("idle", { kind: "open", state: state({ unpushed: ["新增 1 張照片"], blocked: ["local code change"] }) })).toBe("idle");
  });
  it.each(["waitingCi", "ciFailed", "merged"] as const)("%s 時 HEAD 不在遠端了（本機又多了 commit）就停止等待", (from) => {
    expect(transition(from, progress(notPushed, { kind: "Pending" }))).toBe("idle");
  });
});

describe("polls：哪些階段要定時看進度", () => {
  it("等 CI、CI 沒過、已合併要看；其他不用", () => {
    expect((["idle", "committing", "pushing", "pushFailed", "waitingCi", "ciFailed", "merged", "live"] as Phase[]).filter(polls)).toEqual(["waitingCi", "ciFailed", "merged"]);
  });
});

describe("fileLines：發布視窗列出的檔案", () => {
  const c = (path: string, kind: Change["kind"]): Change => ({ path, kind });
  it("圖片資料夾收成一行、記檔數；JSON 和文章一個檔一行", () => {
    expect(fileLines([
      c("site/public/photos/3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47/1280.webp", "Added"),
      c("site/public/photos/3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47/640.webp", "Added"),
      c("site/public/photos/3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47/2048.webp", "Added"),
      c("site/src/content/posts/a.md", "Modified"),
      c("site/src/data/photos/3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47.json", "Added"),
      c("site/src/data/photos/0b7c4d2a-1e3f-4a5b-9c6d-7e8f9a0b1c2d.json", "Deleted"),
    ])).toEqual([
      { mark: "+", path: "site/public/photos/3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47/", files: 3 },
      { mark: "~", path: "site/src/content/posts/a.md", files: 1 },
      { mark: "-", path: "site/src/data/photos/0b7c4d2a-1e3f-4a5b-9c6d-7e8f9a0b1c2d.json", files: 1 },
      { mark: "+", path: "site/src/data/photos/3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47.json", files: 1 },
    ]);
  });
  it("同一個資料夾有新增也有修改時記成修改", () => {
    expect(fileLines([
      c("site/public/photos/x/640.webp", "Modified"),
      c("site/public/photos/x/2048.webp", "Added"),
    ])).toEqual([{ mark: "~", path: "site/public/photos/x/", files: 2 }]);
  });
});
