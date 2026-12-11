import { tr } from "../i18n";
import { commitMessage, tally } from "../commitMessage";
import { fileLines } from "../publishFlow";
import type { PublishApi } from "../hooks/usePublish";
import { PublishSteps } from "./PublishStatus";
import type { PostList } from "../hooks/usePostList";
import { dateFix, draftsIn, problems, problemText, warnsOnly, type Problem } from "../postCheck";
import type { PostFile } from "../ipc/bindings";
import { entryOf } from "../postEdit";

const SHOWN_LINES = 8;

interface Props {
  api: PublishApi;
  posts: PostList;
  photoIds: ReadonlySet<string>;
}

export function PublishDialog({ api, posts, photoIds }: Props) {
  if (!api.open) return null;
  const s = api.snapshot;
  const busy = api.phase === "committing" || api.phase === "pushing";
  const lines = s === null ? [] : fileLines(s.changes);
  const onMain = s?.branch === "main";
  const blocked = s !== null && s.blocked.length > 0;
  const all = s === null ? [] : problems([...posts.posts, ...posts.nested], posts.unreadable, photoIds);
  const found = all.filter((p) => !warnsOnly(p));
  const warnings = all.filter(warnsOnly);
  const titleOf = new Map(posts.posts.map((p) => [p.name, entryOf(p).title]));
  const nameOf = (post: string) => {
    const title = titleOf.get(post) ?? "";
    return title === "" ? post : tr("〈{title}〉", { title });
  };
  const byName = new Map(posts.posts.map((p) => [p.name, p]));
  const fixOf = (p: Problem): { file: PostFile; date: string } | null => {
    const file = p.kind === "badDate" || p.kind === "oddDate" ? byName.get(p.post) : undefined;
    const fix = file === undefined || busy ? null : dateFix(file);
    return file === undefined || fix === null ? null : { file, date: fix.date };
  };
  const fixDate = (file: PostFile) => void posts.fixDate(file).then(api.recheck);
  const drafts = s === null ? [] : draftsIn(posts.posts, s.changes);
  const postsOk = posts.error === null && found.length === 0;
  const canPublish = s !== null && onMain && !blocked && postsOk && s.changes.length > 0 && !busy;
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
            {posts.error !== null && <p className="error post-problems">{tr("讀不到文章，沒辦法檢查：{error}", { error: posts.error })}</p>}
            {posts.fixError !== null && <p className="error fix-error">{posts.fixError}</p>}
            {found.length > 0 && (
              <div className="error post-problems">
                {tr("這些文章會讓網站建置失敗，修好才能發布：")}
                <ProblemList list={found} nameOf={nameOf} fixOf={fixOf} onFix={fixDate} />
              </div>
            )}
            {warnings.length > 0 && (
              <div className="warn post-warnings">
                {tr("可以發布，但這些地方在網站上可能和你想的不一樣：")}
                <ProblemList list={warnings} nameOf={nameOf} fixOf={fixOf} onFix={fixDate} />
              </div>
            )}
            {drafts.length > 0 && (
              <div className="warn draft-note">
                {tr("{n} 篇草稿會一起提交。草稿在 GitHub 上看得到，網站上看不到：", { n: drafts.length })}
                <ul className="files">
                  {drafts.slice(0, SHOWN_LINES).map((p) => <li key={p.name} data-post={p.name}>{nameOf(p.name)}</li>)}
                  {drafts.length > SHOWN_LINES && <li>{tr("…另外 {n} 項", { n: drafts.length - SHOWN_LINES })}</li>}
                </ul>
              </div>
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

interface ProblemListProps {
  list: readonly Problem[];
  nameOf(post: string): string;
  fixOf(p: Problem): { file: PostFile; date: string } | null;
  onFix(file: PostFile): void;
}

function ProblemList({ list, nameOf, fixOf, onFix }: ProblemListProps) {
  return (
    <ul className="files">
      {list.slice(0, SHOWN_LINES).map((p, i) => {
        const fix = fixOf(p);
        return (
          <li key={`${i}:${p.post}`} data-post={p.post}>
            {tr("{post}：{problem}", { post: nameOf(p.post), problem: problemText(p) })}
            {fix !== null && <button className="fix-date" onClick={() => onFix(fix.file)}>{tr("改成 {date}", { date: fix.date })}</button>}
          </li>
        );
      })}
      {list.length > SHOWN_LINES && <li>{tr("…另外 {n} 項", { n: list.length - SHOWN_LINES })}</li>}
    </ul>
  );
}
