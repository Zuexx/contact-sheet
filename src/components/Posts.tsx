import { tr } from "../i18n";
import { usePosts, type PostsOptions } from "../hooks/usePosts";
import { entryOf } from "../postEdit";
import { postDateLabel } from "../postDate";
import type { Photo } from "../library";
import { PostEditor } from "./PostEditor";

export function Posts({ photos, ...props }: PostsOptions & { photos: readonly Photo[] }) {
  const { timeZone, posts, ordered, unreadable, listError, session, editor, state, others, isNew, choose, create, remove } = usePosts(props);
  return (
    <div className="posts" hidden={!props.active}>
      <nav className="post-list">
        <button className="new-post" onClick={create}>{tr("＋ 新文章")}</button>
        {listError !== null && <p className="error">{tr("讀不到文章：{error}", { error: listError })}</p>}
        <ul>
          {isNew && state !== null && (
            <li className="post-item current">
              <span className="post-item-title dim">{tr("（新文章）")}</span>
              <span className="post-item-meta mono">{state.slug}</span>
            </li>
          )}
          {ordered.map((file) => {
            const entry = entryOf(file);
            return (
              <li key={file.name} className={`post-item${file.name === state?.name ? " current" : ""}`} data-name={file.name} onClick={() => choose(file)}>
                <span className={`post-item-title${entry.title === "" ? " dim" : ""}`}>{entry.title === "" ? tr("（沒有標題）") : entry.title}</span>
                <span className="post-item-meta mono">
                  {entry.date === "" ? file.name : postDateLabel(entry.date, timeZone)}
                  {entry.draft && <span className="draft-tag">{tr("草稿")}</span>}
                  {entry.broken && <span className="broken-tag">{tr("frontmatter 有錯")}</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {unreadable.length > 0 && (
          <div className="post-unreadable-list">
            <p className="warn">{tr("{n} 篇讀不了（認不出編碼或沒有權限）：", { n: unreadable.length })}</p>
            <ul className="mono">{unreadable.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        )}
      </nav>
      {state === null ? (
        <div className="post-empty">
          <p>{posts.length === 0 ? tr("還沒有文章。按「＋ 新文章」開始寫。") : tr("從左邊選一篇，或按「＋ 新文章」。")}</p>
        </div>
      ) : (
        <PostEditor key={session} api={editor} editor={state} photos={photos} others={others} onDelete={remove} />
      )}
    </div>
  );
}
