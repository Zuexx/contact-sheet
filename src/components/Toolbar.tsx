import { useState } from "react";
import { tr } from "../i18n";
import { WARN_AT, formatBytes, nearLimit, type Mode } from "../library";
import { LangMenu } from "./LangMenu";
import { StatsKeySettings } from "./StatsKeySettings";
import type { StatsApi } from "../hooks/useStats";
import { SORTS, sortLabel, type Sort } from "../stats";
import { PublishStatus } from "./PublishStatus";
import { UpdatePill } from "./Update";
import type { UpdateApi } from "../hooks/useUpdate";
import type { Progress } from "../ipc/bindings";
import type { Phase } from "../publishFlow";

interface Props {
  count: number;
  totalBytes: number;
  unreadable: readonly string[];
  mode: Mode;
  canSingle: boolean;
  repo: string;
  onMode(mode: Mode): void;
  onPick(): Promise<string | null>;
  onImport(folders: boolean): void;
  pendingCount: number;
  phase: Phase;
  progress: Progress | null;
  onPublish(): void;
  update: UpdateApi;
  sort: Sort;
  onSort(sort: Sort): void;
  stats: StatsApi;
}

export function Toolbar({ count, totalBytes, unreadable, mode, canSingle, repo, onMode, onPick, onImport, pendingCount, phase, progress, onPublish, update, sort, onSort, stats }: Props) {
  const [settings, setSettings] = useState(false);
  const [importMenu, setImportMenu] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const pick = async () => {
    const error = await onPick();
    setPickError(error);
    if (error === null) setSettings(false);
  };
  return (
    <header className="toolbar">
      <h1>Contact Sheet</h1>
      <span className="count">{tr("{count} 張 · {size}", { n: count, count: count.toLocaleString("en-US"), size: formatBytes(totalBytes) })}</span>
      <div className="mode-switch" role="group" aria-label={tr("顯示方式")}>
        <button className={mode === "grid" ? "on" : ""} onClick={() => onMode("grid")}>{tr("格狀")}</button>
        <button className={mode === "single" ? "on" : ""} disabled={!canSingle} onClick={() => onMode("single")}>{tr("單張")}</button>
        <button className={mode === "posts" ? "on" : ""} onClick={() => onMode("posts")}>{tr("文章")}</button>
      </div>
      {nearLimit(count) && (
        <span className="warn" title={tr("Cloudflare Pages 一次部署最多 20,000 個檔案，GitHub 建議 repo 不超過 1–5 GB。該把照片搬到 R2 了。")}>
          {tr("照片已達 {n} 張", { n: WARN_AT.toLocaleString("en-US") })}
        </span>
      )}
      {mode === "grid" && (
        <div className="sort-wrap">
          <select aria-label={tr("排序")} value={sort} onChange={(e) => onSort(e.target.value as Sort)}>
            {SORTS.map((s) => <option key={s} value={s}>{sortLabel(s)}</option>)}
          </select>
          <button className="stats-refresh" disabled={stats.loading} title={stats.error ?? undefined} onClick={stats.refresh}>
            {stats.loading ? tr("讀取次數中…") : tr("重新整理次數")}
          </button>
        </div>
      )}
      {unreadable.length > 0 && (
        <span className="warn" title={unreadable.join("\n")}>{tr("{n} 個照片檔讀不了", { n: unreadable.length })}</span>
      )}
      <span className="grow" />
      <UpdatePill api={update} />
      <div className="import-wrap">
        <button className="import-btn" onClick={() => setImportMenu(!importMenu)}>{tr("匯入照片…")}</button>
        {importMenu && (
          <ul className="import-menu">
            <li><button onClick={() => { setImportMenu(false); onImport(false); }}>{tr("選檔案…")}</button></li>
            <li><button onClick={() => { setImportMenu(false); onImport(true); }}>{tr("選資料夾（不含子資料夾）…")}</button></li>
          </ul>
        )}
      </div>
      <PublishStatus phase={phase} progress={progress} />
      <button className="primary publish-btn" onClick={onPublish}>
        {tr("發布")}{pendingCount > 0 && <span className="badge">{pendingCount}</span>}
      </button>
      <div className="settings-wrap">
        <button className="settings-btn" onClick={() => setSettings(!settings)}>{tr("設定")}</button>
        {settings && (
          <div className="settings">
            <div className="settings-label">{tr("contact-sheet 資料夾")}</div>
            <div className="repo-path">{repo}</div>
            <button onClick={() => void pick()}>{tr("換資料夾…")}</button>
            {pickError !== null && <p className="error">{pickError}</p>}
            <StatsKeySettings api={stats} />
          </div>
        )}
      </div>
      <LangMenu />
    </header>
  );
}
