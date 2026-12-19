import { useState } from "react";
import { tr } from "../i18n";
import { commands } from "../ipc/bindings";
import type { Photo } from "../library";
import { isCover, seriesMenu, type SeriesBook } from "../series";
import { SeriesForm, seriesErrorText } from "./SeriesForms";

export const NEW_SERIES = "+new";

interface Props {
  photo: Photo;
  photos: readonly Photo[];
  book: SeriesBook;
  onSaved(record: Photo): void;
}

type Mode = "pick" | "new" | "rename";

export function SeriesPicker({ photo, photos, book, onSaved }: Props) {
  const [mode, setMode] = useState<Mode>("pick");
  const [error, setError] = useState<string | null>(null);
  const current = photo.series ?? null;
  const menu = seriesMenu(book.list, photos, current);
  const series = book.list.find((s) => s.slug === current);
  const cover = isCover(book.list, photo);
  const disabled = book.error !== null;

  const fail = (e: unknown) => setError(seriesErrorText(e));
  const assign = (slug: string | null) => {
    commands.setSeries(photo.id, slug).then(
      ({ record, series: list }) => { setError(null); onSaved(record); book.saved(list); },
      fail,
    );
  };
  const pick = (value: string) => {
    if (value === NEW_SERIES) { setMode("new"); return; }
    setMode("pick");
    assign(value === "" ? null : value);
  };
  const toggleCover = () => {
    if (current === null) return;
    commands.setSeriesCover(current, cover ? null : photo.id).then(
      (list) => { setError(null); book.saved(list); },
      fail,
    );
  };

  return (
    <div className="series">
      <label>{tr("主題")}</label>
      <select className="series-menu" value={mode === "new" ? NEW_SERIES : current ?? ""} disabled={disabled} onChange={(e) => pick(e.target.value)}>
        {menu.map((m) => (
          <option key={m.slug ?? ""} value={m.slug ?? ""}>{tr("{name}（{n}）", { name: m.label, n: m.count })}</option>
        ))}
        <option value={NEW_SERIES}>{tr("＋ 新主題…")}</option>
      </select>
      {book.error !== null && <p className="error">{tr("讀不到主題表，先修好 series.json：{error}", { error: book.error })}</p>}
      {mode === "new" && (
        <SeriesForm book={book} onDone={(slug) => { setMode("pick"); assign(slug); }} onCancel={() => setMode("pick")} />
      )}
      {mode === "rename" && series !== undefined && (
        <SeriesForm key={series.slug} book={book} editing={series} onDone={() => setMode("pick")} onCancel={() => setMode("pick")} />
      )}
      {mode === "pick" && series !== undefined && (
        <div className="cover-row">
          <button className={cover ? "series-cover on" : "series-cover"} disabled={disabled} onClick={toggleCover}>
            {cover ? tr("主題封面 ✓") : tr("設為主題封面")}
          </button>
          <button className="series-rename" disabled={disabled} onClick={() => setMode("rename")}>{tr("改名…")}</button>
        </div>
      )}
      {mode === "pick" && cover && <div className="hint">{tr("再按一次改回最新一張")}</div>}
      {error !== null && <p className="error">{error}</p>}
    </div>
  );
}
