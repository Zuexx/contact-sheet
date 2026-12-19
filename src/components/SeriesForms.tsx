import { useState } from "react";
import { tr } from "../i18n";
import { commands, type SeriesError } from "../ipc/bindings";
import { tidySlugInput } from "../postSlug";
import { seriesSlugProblem, slugsOf, type Series, type SeriesBook, type SeriesProblem } from "../series";

function isSeriesError(e: unknown): e is SeriesError {
  return typeof e === "object" && e !== null && "kind" in e;
}

export function seriesErrorText(e: unknown): string {
  if (!isSeriesError(e)) return tr("沒有存到：{error}", { error: String(e) });
  switch (e.kind) {
    case "BadSlug": return tr("網址只能用 a-z、0-9 和 -");
    case "Reserved": return tr("unknown 保留給沒有主題的圖");
    case "Taken": return tr("別的主題已經用了這個網址");
    case "EmptyName": return tr("名稱不能是空的");
    case "Locked": return tr("這個主題已經發布，網址不能改");
    case "NotFound": return tr("找不到主題 {slug}", { slug: e.slug });
    case "NotRender": return tr("只有生成圖能放進主題");
    case "NotInSeries": return tr("這張不在這個主題裡");
    case "Store": return tr("沒有存到：{error}", { error: e.message });
    default: {
      const _exhaustive: never = e;
      return _exhaustive;
    }
  }
}

function problemText(p: SeriesProblem): string {
  switch (p) {
    case "invalid": return tr("網址只能用 a-z、0-9 和 -");
    case "reserved": return tr("unknown 保留給沒有主題的圖");
    case "taken": return tr("別的主題已經用了這個網址");
    case "locked": return tr("這個主題已經發布，網址不能改");
    default: {
      const _exhaustive: never = p;
      return _exhaustive;
    }
  }
}

interface FormProps {
  book: SeriesBook;
  editing?: Series;
  onDone(slug: string): void;
  onCancel(): void;
}

export function SeriesForm({ book, editing, onDone, onCancel }: FormProps) {
  const [name, setName] = useState(editing?.name ?? "");
  const [slug, setSlug] = useState(editing?.slug ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = editing !== undefined && book.published.includes(editing.slug);
  const problem = slug === "" ? null : seriesSlugProblem(slug, slugsOf(book.list), book.published, editing?.slug);
  const ready = name.trim() !== "" && slug !== "" && problem === null && !busy;

  const submit = () => {
    if (!ready) return;
    setBusy(true);
    const saving = editing === undefined ? commands.createSeries(slug, name) : commands.renameSeries(editing.slug, name, slug);
    saving.then(
      (list) => { if (editing === undefined) book.saved(list); else book.renamed(list, editing.slug, slug); onDone(slug); },
      (e: unknown) => { setError(seriesErrorText(e)); setBusy(false); },
    );
  };

  return (
    <div className="new-series">
      <label className="first">{tr("名稱")}</label>
      <input className="series-name" value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
      <label>{tr("網址")}</label>
      <input className="series-slug mono" value={slug} readOnly={locked} onChange={(e) => setSlug(tidySlugInput(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
      <div className="hint mono">
        {locked ? tr("/series/{slug}/ · 已經發布，網址不能改", { slug }) : tr("/series/{slug}/ · 發布後不能改", { slug: slug === "" ? "…" : slug })}
      </div>
      {problem !== null && <p className="error">{problemText(problem)}</p>}
      {error !== null && <p className="error">{error}</p>}
      <div className="actions">
        <button onClick={onCancel}>{tr("取消")}</button>
        <button className="primary" disabled={!ready} onClick={submit}>{editing === undefined ? tr("建立") : tr("儲存")}</button>
      </div>
    </div>
  );
}
