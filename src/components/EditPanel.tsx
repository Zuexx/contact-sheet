import { useCallback, useState } from "react";
import { tr } from "../i18n";
import { commands } from "../ipc/bindings";
import { exposure, photoSyntax, takenLabel, type Photo } from "../library";
import { useAutosave, type Text } from "../hooks/useAutosave";
import { useClipboard } from "../hooks/useClipboard";
import { useFlash } from "../hooks/useFlash";
import { PhotoImage } from "./PhotoImage";

interface Props {
  photo: Photo;
  preview: boolean;
  onSaved(record: Photo): void;
}

export function EditPanel({ photo, preview, onSaved }: Props) {
  const [text, setText] = useState<Text>({ title: photo.title, caption: photo.caption });
  const save = useCallback(async ({ title, caption }: Text) => {
    onSaved(await commands.updateText(photo.id, title, caption));
  }, [photo.id, onSaved]);
  const autosave = useAutosave(save);
  const copy = useClipboard();
  const [copied, flashCopied] = useFlash(1500);
  const [copyError, setCopyError] = useState<string | null>(null);

  const change = (next: Text) => {
    setText(next);
    autosave.schedule(next);
  };

  const syntax = photoSyntax(photo.id);
  const onCopy = () => {
    copy(syntax).then(() => { setCopyError(null); flashCopied(); }, (e: unknown) => setCopyError(String(e)));
  };

  const camera = [photo.model, exposure(photo)].filter((s) => s !== "").join(" · ");
  return (
    <aside className="edit">
      {preview && <div className="preview" style={{ aspectRatio: `${photo.width} / ${photo.height}`, background: photo.color }}><PhotoImage photo={photo} size={640} /></div>}
      <div className="lcd">
        <div>{camera}</div>
        <div>{takenLabel(photo)}</div>
        <div className="lcd-id">{photo.id}</div>
      </div>
      <label htmlFor="edit-title">{tr("標題")}</label>
      <input id="edit-title" className="title" value={text.title} onChange={(e) => change({ ...text, title: e.target.value })} onBlur={autosave.flush} />
      <label htmlFor="edit-caption">{tr("說明")}</label>
      <textarea id="edit-caption" className="caption" placeholder={tr("（選填）")} value={text.caption} onChange={(e) => change({ ...text, caption: e.target.value })} onBlur={autosave.flush} />
      {autosave.error !== null && <p className="error">{tr("沒有存到：{error}", { error: autosave.error })}</p>}
      <button className="copy" title={tr("貼進文章就會顯示這張照片")} onClick={onCopy}>
        {copied ? tr("已複製") : tr("複製 {syntax}", { syntax })}
      </button>
      {copyError !== null && <p className="error">{tr("複製失敗：{error}", { error: copyError })}</p>}
    </aside>
  );
}
