import { useCallback, useState } from "react";
import { tr } from "../i18n";
import { commands } from "../ipc/bindings";
import { photoSyntax, takenLabel, type Photo } from "../library";
import { cameraLine, isRender } from "../renderInfo";
import { removalError } from "../removal";
import type { RemoveFailure } from "../ipc/bindings";
import { useAutosave, type Text } from "../hooks/useAutosave";
import { useClipboard } from "../hooks/useClipboard";
import { useFlash } from "../hooks/useFlash";
import { FocusPicker } from "./FocusPicker";
import { PhotoImage } from "./PhotoImage";
import { SeriesPicker } from "./SeriesPicker";
import type { SeriesBook } from "../series";
import type { PostUses } from "../postUse";
import type { Counts } from "../ipc/bindings";
import { statsLine } from "../stats";

interface Props {
  photo: Photo;
  preview: boolean;
  onSaved(record: Photo): void;
  onRemoved(id: string): void;
  uses: PostUses;
  photos: readonly Photo[];
  series: SeriesBook;
  stats: { counts: ReadonlyMap<string, Counts>; error: string | null };
}

export function EditPanel({ photo, preview, onSaved, onRemoved, uses, photos, series, stats }: Props) {
  const [text, setText] = useState<Text>({ title: photo.title, caption: photo.caption });
  const save = useCallback(async ({ title, caption }: Text) => {
    onSaved(await commands.updateText(photo.id, title, caption));
  }, [photo.id, onSaved]);
  const autosave = useAutosave(save);
  const copy = useClipboard();
  const [copied, flashCopied] = useFlash(1500);
  const [copyError, setCopyError] = useState<string | null>(null);

  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<RemoveFailure | null>(null);
  const remove = () => {
    setRemoving(true);
    commands.removePhoto(photo.id).then(
      () => onRemoved(photo.id),
      (e: unknown) => { setRemoveError(removalError(e)); setRemoving(false); setConfirming(false); },
    );
  };

  const change = (next: Text) => {
    setText(next);
    autosave.schedule(next);
  };

  const syntax = photoSyntax(photo.id);
  const onCopy = () => {
    copy(syntax).then(() => { setCopyError(null); flashCopied(); }, (e: unknown) => setCopyError(String(e)));
  };

  const camera = cameraLine(photo);
  return (
    <aside className="edit">
      {preview && <div className="preview" style={{ aspectRatio: `${photo.width} / ${photo.height}`, background: photo.color }}><PhotoImage photo={photo} size={640} /></div>}
      <div className="lcd">
        <div>{camera}</div>
        <div>{takenLabel(photo)}</div>
        <div className="lcd-id">{photo.id}</div>
      </div>
      <div className={stats.error === null ? "stats-line" : "stats-line off"}>{stats.error ?? statsLine(stats.counts.get(photo.id))}</div>
      {isRender(photo) && (
        <>
          <span className="prompt-label">{tr("Prompt（唯讀）")}</span>
          <pre className="prompt" tabIndex={0}>{photo.render.prompt}</pre>
        </>
      )}
      <label htmlFor="edit-title">{tr("標題")}</label>
      <input id="edit-title" className="title" value={text.title} onChange={(e) => change({ ...text, title: e.target.value })} onBlur={autosave.flush} />
      <label htmlFor="edit-caption">{tr("說明")}</label>
      <textarea id="edit-caption" className="caption" placeholder={tr("（選填）")} value={text.caption} onChange={(e) => change({ ...text, caption: e.target.value })} onBlur={autosave.flush} />
      {autosave.error !== null && <p className="error">{tr("沒有存到：{error}", { error: autosave.error })}</p>}
      {isRender(photo) && <SeriesPicker photo={photo} photos={photos} book={series} onSaved={onSaved} />}
      <FocusPicker photo={photo} onSaved={onSaved} />
      <button className="copy" title={tr("貼進文章就會顯示這張照片")} onClick={onCopy}>
        {copied ? tr("已複製") : tr("複製 {syntax}", { syntax })}
      </button>
      {copyError !== null && <p className="error">{tr("複製失敗：{error}", { error: copyError })}</p>}
      {uses.posts.length > 0 && (
        <div className="used-in">
          <span className="dim">{tr("用在：")}</span>
          {uses.posts.map((p) => (
            <button key={p.name} className="used-in-post" data-name={p.name} onClick={() => uses.open(p.name)}>
              {p.title === "" ? p.name : tr("〈{title}〉", { title: p.title })}
            </button>
          ))}
        </div>
      )}
      <div className="remove">
        {confirming ? (
          <div className="remove-confirm">
            <p>{tr("從網站移除這張照片？網站上的圖片和 JSON 會刪掉，原圖不會動。發布後才會從網站上消失。")}</p>
            <div className="actions">
              <button disabled={removing} onClick={() => setConfirming(false)}>{tr("取消")}</button>
              <button className="danger" disabled={removing} onClick={remove}>{tr("移除")}</button>
            </div>
          </div>
        ) : (
          <button className="remove-btn" onClick={() => { setRemoveError(null); setConfirming(true); }}>{tr("從網站移除…")}</button>
        )}
        {removeError?.kind === "Blocked" && (
          <div className="remove-blocked">
            <p className="error">{tr("這張照片被下面的文章用到，先從文章裡拿掉才能移除：")}</p>
            <ul>{removeError.posts.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )}
        {removeError?.kind === "Failed" && <p className="error">{tr("移除失敗：{error}", { error: removeError.message })}</p>}
      </div>
    </aside>
  );
}
