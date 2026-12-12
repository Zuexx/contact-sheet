import { useState, type ReactNode } from "react";
import { tr } from "../i18n";
import type { Photo } from "../library";
import { fromLocalInput, toLocalInput, typedDate } from "../postDate";
import { POST_FONTS, type Fields, type PostFont } from "../postFile";
import { slugProblem, tidySlugInput, type SlugProblem } from "../postSlug";
import { PhotoImage } from "./PhotoImage";

interface Props {
  fields: Fields;
  slug: string;
  published: boolean;
  others: ReadonlySet<string>;
  library: ReadonlyMap<string, Photo>;
  renameError: string | null;
  onFields(next: Fields): void;
  onRename(to: string): void;
}

function slugNote(problem: SlugProblem | null): string | null {
  switch (problem) {
    case "locked": return tr("已發布，網址不能改（改了舊網址會失效）");
    case "invalid": return tr("網址只能用小寫英數和 -，不能以 - 開頭或結尾，最長 200 字");
    case "taken": return tr("別篇已經用了這個網址");
    case null: return null;
  }
}

function fontName(font: PostFont): string {
  switch (font) {
    case "": return tr("預設（黑體）");
    case "serif": return tr("思源宋體");
    case "kai": return tr("霞鶩文楷");
    case "iansui": return tr("芫荽");
  }
}

const FONT_CHOICES: PostFont[] = ["", ...POST_FONTS];
const isFontChoice = (s: string): s is PostFont => (FONT_CHOICES as string[]).includes(s);

function move<T>(list: readonly T[], at: number, by: -1 | 1): T[] {
  const next = [...list];
  const to = at + by;
  if (to < 0 || to >= next.length) return next;
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

function FormThumb({ id, photo, children }: { id: string; photo: Photo | undefined; children: ReactNode }) {
  return (
    <div className={`form-thumb${photo === undefined ? " missing" : ""}`} data-id={id}>
      <div className="thumb-frame" title={photo === undefined ? tr("照片庫裡沒有這張：{id}", { id }) : photo.title || id}>
        {photo === undefined
          ? <span className="thumb-missing"><b>{tr("找不到")}</b><span className="mono">{id.slice(0, 8)}</span></span>
          : <PhotoImage photo={photo} size={640} />}
      </div>
      <div className="thumb-actions">{children}</div>
    </div>
  );
}

interface SlugProps {
  slug: string;
  published: boolean;
  others: ReadonlySet<string>;
  renameError: string | null;
  onRename(to: string): void;
}

function SlugField({ slug, published, others, renameError, onRename }: SlugProps) {
  const [slugInput, setSlugInput] = useState(slug);
  const problem = published ? "locked" : slugInput === slug ? null : slugProblem(slugInput, others, false);
  const canApply = !published && slugInput !== slug && problem === null;
  const apply = () => { if (canApply) onRename(slugInput); };
  const note = slugNote(problem) ?? renameError;
  return (
    <>
      <label htmlFor="post-slug">{tr("網址")}</label>
      <div className="post-slug-row">
        <span className="dim mono">/posts/</span>
        <input
          id="post-slug"
          className={`post-slug mono${problem !== null && !published ? " bad" : ""}`}
          value={published ? slug : slugInput}
          readOnly={published}
          onChange={(e) => setSlugInput(tidySlugInput(e.target.value))}
          onBlur={apply}
          onKeyDown={(e) => { if (e.key === "Enter") apply(); }}
        />
        {!published && <button className="slug-apply" disabled={!canApply} onClick={apply}>{tr("改網址")}</button>}
      </div>
      {note !== null && <p className={`slug-note${published ? " dim" : " error"}`}>{note}</p>}
    </>
  );
}

function DateText({ date, onDate }: { date: string; onDate(date: string): void }) {
  const [draft, setDraft] = useState(date);
  return (
    <>
      <input id="post-date" className="post-date mono bad" value={draft} onChange={(e) => {
        setDraft(e.target.value);
        const typed = typedDate(e.target.value);
        if (typed !== null) onDate(typed);
      }} />
      <p className="date-note error">{tr("app 認不得這個日期，直接改字，例如 2026-12-10T14:30+08:00")}</p>
    </>
  );
}

export function PostForm({ fields, slug, published, others, library, renameError, onFields, onRename }: Props) {
  const set = (patch: Partial<Fields>) => onFields({ ...fields, ...patch });

  const local = toLocalInput(fields.date);

  return (
    <div className="post-form">
      <div className="pf pf-title">
        <label htmlFor="post-title">{tr("標題")}</label>
        <input id="post-title" className="post-title" value={fields.title} placeholder={tr("（發布前要填）")} onChange={(e) => set({ title: e.target.value })} />
      </div>
      <div className="pf pf-date">
        <label htmlFor="post-date">{tr("日期時間")}</label>
        {local === null && fields.date !== ""
          ? <DateText key={slug} date={fields.date} onDate={(date) => set({ date })} />
          : <input id="post-date" className="post-date" type="datetime-local" min="0001-01-01T00:00" max="9999-12-31T23:59" value={local ?? ""} onChange={(e) => {
            const date = fromLocalInput(e.target.value);
            if (date !== null) set({ date });
          }} />}
      </div>
      <div className="pf pf-slug">
        <SlugField key={slug} slug={slug} published={published} others={others} renameError={renameError} onRename={onRename} />
      </div>
      <div className="pf pf-font">
        <label htmlFor="post-font">{tr("字型")}</label>
        <select id="post-font" className="post-font" value={fields.font} title={tr("整篇文章在網站上用的字型")} onChange={(e) => { if (isFontChoice(e.target.value)) set({ font: e.target.value }); }}>
          {FONT_CHOICES.map((f) => <option key={f} value={f}>{fontName(f)}</option>)}
        </select>
      </div>
      <label className="pf pf-draft post-draft-label">
        <input className="post-draft" type="checkbox" checked={fields.draft} onChange={(e) => set({ draft: e.target.checked })} />
        {tr("草稿（網站上不顯示）")}
      </label>
      <div className="pf pf-desc">
        <label htmlFor="post-desc">{tr("摘要")}</label>
        <input id="post-desc" className="post-desc" value={fields.description} placeholder={tr("（選填）")} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="pf pf-cover post-cover">
        <span className="field-label">{tr("封面")}</span>
        {fields.cover === ""
          ? <span className="dim">{tr("沒設定（網站用內文第一張）")}</span>
          : (
            <FormThumb id={fields.cover} photo={library.get(fields.cover)}>
              <button className="thumb-remove" title={tr("清掉封面")} onClick={() => set({ cover: "" })}>×</button>
            </FormThumb>
          )}
      </div>
      <div className="pf pf-photos post-photos">
        <span className="field-label">{tr("文末印樣")}</span>
        {fields.photos.length === 0
          ? <span className="dim">{tr("沒有")}</span>
          : (
            <ol className="thumb-row">
              {fields.photos.map((id, i) => (
                <li key={`${id}-${i}`}>
                  <FormThumb id={id} photo={library.get(id)}>
                    <span className="thumb-no mono">{i + 1}</span>
                    <button className="thumb-earlier" title={tr("往前")} disabled={i === 0} onClick={() => set({ photos: move(fields.photos, i, -1) })}>←</button>
                    <button className="thumb-later" title={tr("往後")} disabled={i === fields.photos.length - 1} onClick={() => set({ photos: move(fields.photos, i, 1) })}>→</button>
                    <button className="thumb-remove" title={tr("從文末印樣拿掉")} onClick={() => set({ photos: fields.photos.filter((_, j) => j !== i) })}>×</button>
                  </FormThumb>
                </li>
              ))}
            </ol>
          )}
      </div>
    </div>
  );
}
