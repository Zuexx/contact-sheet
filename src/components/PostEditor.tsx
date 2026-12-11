import { useState } from "react";
import { tr } from "../i18n";
import type { PostError } from "../ipc/bindings";
import { bodyOf, withBody, withFields } from "../postEdit";
import { parsePost, type Fields, type FrontError } from "../postFile";
import type { Editor } from "../postSave";
import { addToPrints, setCover } from "../postInsert";
import { followDate } from "../postSlug";
import { inlinePhotos, photosOf } from "../postUse";
import type { Photo } from "../library";
import type { PostEditorApi } from "../hooks/usePostEditor";
import { usePostToolbar } from "../hooks/usePostToolbar";
import { PostForm } from "./PostForm";
import { PostStrip } from "./PostStrip";
import { PostToolbar } from "./PostToolbar";

interface Props {
  api: PostEditorApi;
  editor: Editor;
  photos: readonly Photo[];
  others: ReadonlySet<string>;
  onDelete(): Promise<PostError | null>;
}

function frontProblem(error: FrontError): string {
  switch (error.kind) {
    case "yaml": return tr("frontmatter 的 YAML 讀不了：{message}", { message: error.message });
    case "toml": return tr("frontmatter 是 TOML（+++），app 只認得 YAML（---）");
    case "notMap": return tr("frontmatter 不是「欄位: 值」的格式");
    case "field": return tr("欄位 {field} 的格式網站讀不了", { field: error.field });
  }
}

function renameProblem(error: PostError): string | null {
  switch (error.kind) {
    case "Locked": return tr("這篇已經發布，網址不能改");
    case "Exists": return tr("別篇已經用了這個網址");
    case "Invalid": return tr("網址不合規則");
    case "Failed": return tr("改網址失敗：{error}", { error: error.message });
    case "Conflict":
    case "Unreadable":
    case "NotFound": return null;
  }
}

function statusLabel(e: Editor): string {
  if (e.name === null && e.status === "clean") return tr("打字後才建檔");
  switch (e.status) {
    case "clean": return tr("已存");
    case "dirty": return e.held ? tr("沒存到") : tr("還沒存");
    case "saving": return tr("存檔中…");
    case "conflict":
    case "unreadable":
    case "gone": return tr("自動存已停止");
  }
}

function Banner({ api, editor }: { api: PostEditorApi; editor: Editor }) {
  switch (editor.status) {
    case "conflict":
      return (
        <div className="post-banner post-conflict">
          <p>{tr("這篇在 app 外被改過。要留哪一個版本？另一個會被換掉。")}</p>
          {editor.theirs !== null && (
            <details>
              <summary>{tr("看檔案裡的版本")}</summary>
              <pre className="mono">{editor.theirs.text}</pre>
            </details>
          )}
          <div className="actions">
            <button onClick={api.useFile}>{tr("用檔案裡的版本")}</button>
            <button className="primary" onClick={api.useMine}>{tr("用 app 裡的版本")}</button>
          </div>
        </div>
      );
    case "unreadable":
      return (
        <div className="post-banner post-unreadable">
          <p>{tr("這篇讀不了（認不出編碼或沒有權限）。app 先停止自動存；在別的編輯器處理好後回到 app，會讓你選要留哪個版本。")}</p>
        </div>
      );
    case "gone":
      return (
        <div className="post-banner post-gone">
          <p>{tr("這篇在 app 外被刪掉了。app 裡的內容還在，自動存先停止。")}</p>
          <div className="actions">
            <button className="primary" onClick={api.recreate}>{tr("用 app 裡的內容重新建立")}</button>
          </div>
        </div>
      );
    default:
      if (editor.error === null && editor.encoding !== null) {
        return <p className="dim post-encoding">{tr("這篇原本是 {encoding}，存檔時會轉成 UTF-8。", { encoding: editor.encoding })}</p>;
      }
      return editor.error === null ? null : <p className="error post-save-error">{tr("沒有存到：{error}。再打一個字會重試。", { error: editor.error })}</p>;
  }
}

export function PostEditor({ api, editor, photos, others, onDelete }: Props) {
  const [renameError, setRenameError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const parsed = parsePost(editor.text);
  const toolbar = usePostToolbar((body) => api.edit(withBody(editor.text, body)));
  const [picking, setPicking] = useState(false);
  const used = photosOf(editor.text);
  const inBody = new Set(inlinePhotos(bodyOf(editor.text)));
  const fields = parsed.ok ? parsed.post.fields : null;
  const setFields = (next: Fields) => {
    const text = withFields(editor.text, next);
    if (text !== null) api.edit(text);
  };

  const rename = (to: string) => {
    setRenameError(null);
    void api.rename(to).then((err) => setRenameError(err === null ? null : renameProblem(err)));
  };
  const remove = () => {
    setDeleting(true);
    void onDelete().then((err) => {
      setDeleting(false);
      if (err === null) return;
      setConfirming(false);
      setDeleteError(err.kind === "Failed" ? err.message : err.kind);
    });
  };

  return (
    <section className="post-editor">
      <Banner api={api} editor={editor} />
      {parsed.ok ? (
        <PostForm
          fields={parsed.post.fields}
          slug={editor.slug}
          published={editor.published}
          others={others}
          renameError={renameError}
          onFields={(fields) => {
            setFields(fields);
            const moved = fields.date !== parsed.post.fields.date && !editor.published;
            const slug = moved ? followDate(editor.slug, fields.date, others) : null;
            if (slug !== null) rename(slug);
          }}
          onRename={rename}
        />
      ) : (
        <div className="post-form post-broken">
          <p className="error">{frontProblem(parsed.error)}</p>
          <p className="dim">{tr("表單先關閉；內文照樣可以改，frontmatter 會原樣保留。要改 frontmatter 請用別的編輯器。")}</p>
          <pre className="mono">{parsed.raw.rawFront?.replace(/^\r?\n/, "")}</pre>
        </div>
      )}
      <PostToolbar api={toolbar} onPickPhoto={() => setPicking(true)} />
      <div className="post-write">
        <textarea
          ref={toolbar.area}
          className="post-body mono"
          spellCheck={false}
          placeholder={tr("用 Markdown 寫內文…")}
          value={bodyOf(editor.text)}
          onChange={(e) => api.edit(withBody(editor.text, e.target.value))}
          onKeyDown={(e) => {
            if (picking && e.key === "Escape") { e.preventDefault(); setPicking(false); return; }
            toolbar.onKeyDown(e);
          }}
          onBlur={() => void api.flush()}
        />
      </div>
      <PostStrip
        photos={photos}
        used={used}
        inBody={inBody}
        fields={fields}
        picking={picking}
        onInsert={(id) => { toolbar.insertPhoto(id); setPicking(false); }}
        onPrint={(id) => { if (fields !== null) setFields(addToPrints(fields, id)); }}
        onCover={(id) => { if (fields !== null) setFields(setCover(fields, id)); }}
      />
      <footer className="post-foot">
        <span className={`post-status ${editor.status}`}>{statusLabel(editor)}</span>
        <span className="grow" />
        {confirming ? (
          <div className="post-delete-confirm">
            <p>{tr("刪除這篇文章？已經發布的話，下次發布時網站上的這篇也會被拿掉；照片不會被刪。")}</p>
            <div className="actions">
              <button disabled={deleting} onClick={() => setConfirming(false)}>{tr("取消")}</button>
              <button className="danger" disabled={deleting} onClick={remove}>{tr("刪除")}</button>
            </div>
          </div>
        ) : (
          <button className="post-delete remove-btn" onClick={() => { setDeleteError(null); setConfirming(true); }}>{tr("刪除文章…")}</button>
        )}
        {deleteError !== null && <p className="error">{tr("刪除失敗：{error}", { error: deleteError })}</p>}
      </footer>
    </section>
  );
}
