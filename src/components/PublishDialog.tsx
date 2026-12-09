import { tr } from "../i18n";
import { commitMessage, tally } from "../commitMessage";
import { fileLines } from "../publishFlow";
import type { PublishApi } from "../hooks/usePublish";
import { PublishSteps } from "./PublishStatus";

const SHOWN_LINES = 8;

export function PublishDialog({ api }: { api: PublishApi }) {
  if (!api.open) return null;
  const s = api.snapshot;
  const busy = api.phase === "committing" || api.phase === "pushing";
  const lines = s === null ? [] : fileLines(s.changes);
  const onMain = s?.branch === "main";
  const blocked = s !== null && s.blocked.length > 0;
  const canPublish = s !== null && onMain && !blocked && s.changes.length > 0 && !busy;
  return (
    <div className="scrim">
      <div className="dlg publish-dlg">
        <h3>{tr("發布")}</h3>
        {s === null ? <p className="dim">{tr("讀取中…")}</p> : (
          <>
            {!onMain && <p className="error">{tr("目前在 {branch} 分支，切回 main 才能發布", { branch: s.branch })}</p>}
            {s.changes.length === 0
              ? <p className="dim nothing">{tr("沒有要發布的改動")}</p>
              : (
                <>
                  <div className="mono commit-msg">{commitMessage(tally(s.changes))}</div>
                  <ul className="files">
                    {lines.slice(0, SHOWN_LINES).map((l) => (
                      <li key={l.path}>{l.mark} {l.path}{l.files > 1 ? ` (${tr("{n} 檔", { n: l.files })})` : ""}</li>
                    ))}
                    {lines.length > SHOWN_LINES && <li>{tr("…另外 {n} 項", { n: lines.length - SHOWN_LINES })}</li>}
                  </ul>
                </>
              )}
            {s.outside.length > 0 && (
              <>
                <div className="warn outside-note">{tr("另外有 {n} 個沒提交的檔案不在發布範圍，不會被提交：", { n: s.outside.length })}</div>
                <ul className="files outside">
                  {s.outside.slice(0, SHOWN_LINES).map((p) => <li key={p}>{p}</li>)}
                  {s.outside.length > SHOWN_LINES && <li>{tr("…另外 {n} 項", { n: s.outside.length - SHOWN_LINES })}</li>}
                </ul>
              </>
            )}
            {blocked && (
              <div className="error blocked">
                {tr("本機 main 有 {n} 個不只動照片和文章的 commit 還沒進 GitHub，發布會把它們一起推出去，所以先擋下。把它們移到別的分支、用 PR 合進 main 後再發布：", { n: s.blocked.length })}
                <ul className="files">
                  {s.blocked.slice(0, SHOWN_LINES).map((subject, i) => <li key={`${i}:${subject}`}>{subject}</li>)}
                  {s.blocked.length > SHOWN_LINES && <li>{tr("…另外 {n} 項", { n: s.blocked.length - SHOWN_LINES })}</li>}
                </ul>
              </div>
            )}
            {!blocked && s.unpushed.length > 0 && (
              <div className="error unpushed">
                {api.error !== null && api.phase === "pushFailed"
                  ? tr("上次 push 失敗：{error}", { error: api.error })
                  : tr("上次 push 沒有成功。")}
                {" "}{tr("commit「{subject}」還在本機。", { subject: s.unpushed[0] })}
              </div>
            )}
          </>
        )}
        {api.error !== null && api.phase === "idle" && <p className="error">{api.error}</p>}
        {api.note !== null && (s === null || s.unpushed.length === 0) && <p className="dim sync-note">{tr("沒能先同步遠端的 main：{error}", { error: api.note })}</p>}
        <PublishSteps phase={api.phase} />
        <div className="actions">
          <button onClick={api.hide}>{tr("關閉")}</button>
          {s !== null && !blocked && s.unpushed.length > 0 && (
            <button disabled={busy || !onMain} onClick={() => void api.retry()}>{tr("只重試 push")}</button>
          )}
          <button className="primary" disabled={!canPublish} onClick={() => void api.publish()}>
            {busy ? tr("發布中…") : tr("提交並 push")}
          </button>
        </div>
      </div>
    </div>
  );
}
