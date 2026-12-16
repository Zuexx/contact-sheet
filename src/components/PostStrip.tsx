import { useMemo, useRef, useState } from "react";
import { tr } from "../i18n";
import { takenLabel, visibleRange, type Photo } from "../library";
import type { Fields } from "../postFile";
import { useElementSize } from "../hooks/useElementSize";
import { PhotoImage } from "./PhotoImage";
import { RenderMark } from "./RenderMark";

const CELL_WIDTH = 150;
const CELL_GAP = 8;
const ITEM = CELL_WIDTH + CELL_GAP;
const PADDING = 14;
const OVERSCAN = 4;

interface Props {
  photos: readonly Photo[];
  used: readonly string[];
  inBody: ReadonlySet<string>;
  fields: Fields | null;
  picking: boolean;
  onInsert(id: string): void;
  onPrint(id: string): void;
  onCover(id: string): void;
}

const keep = (e: { preventDefault(): void }) => e.preventDefault();

export function PostStrip({ photos, used, inBody, fields, picking, onInsert, onPrint, onCover }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const size = useElementSize(box);
  const [scroll, setScroll] = useState(0);
  const [mine, setMine] = useState(false);
  const onlyMine = mine && !picking;
  const usedSet = useMemo(() => new Set(used), [used]);
  const shown = useMemo(() => (onlyMine ? photos.filter((p) => usedSet.has(p.id)) : photos), [onlyMine, photos, usedSet]);
  const range = visibleRange(shown.length, ITEM, scroll - PADDING, size.width, OVERSCAN);
  const cells = shown.slice(range.first, range.last + 1);
  const prints = new Set(fields?.photos ?? []);

  const empty = photos.length === 0
    ? tr("照片庫還沒有照片。先在格狀模式「匯入照片…」。")
    : shown.length === 0 ? tr("這篇還沒用到照片。") : null;

  return (
    <section className={`post-strip${picking ? " picking" : ""}`} aria-label={tr("照片條")}>
      <div className="strip-head">
        <span className="strip-title">{tr("照片")}</span>
        <span className="dim mono strip-count">{onlyMine ? tr("{n} / {total} 張", { n: shown.length, total: photos.length }) : tr("{n} 張", { n: photos.length })}</span>
        <label className="strip-mine-label">
          <input className="strip-mine" type="checkbox" checked={mine} disabled={picking} onChange={(e) => setMine(e.target.checked)} />
          {tr("只看這篇用到的")}
        </label>
        <span className="grow" />
        <span className={picking ? "strip-hint warn" : "strip-hint dim"}>
          {picking ? tr("點一張照片，插入到游標那一行之後（Esc 取消）") : tr("點照片插入到內文")}
        </span>
      </div>
      <div
        className="strip-scroll"
        ref={box}
        onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}
        onWheel={(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY; }}
      >
        {empty !== null && <p className="strip-empty dim">{empty}</p>}
        <div className="strip-inner" style={{ width: shown.length * ITEM - CELL_GAP + PADDING * 2 }}>
          {cells.map((p, i) => {
            const at = range.first + i;
            const isCover = fields?.cover === p.id;
            const printed = prints.has(p.id);
            const cls = ["strip-cell", inBody.has(p.id) ? "in-body" : "", isCover ? "is-cover" : "", printed ? "printed" : ""].filter(Boolean).join(" ");
            return (
              <div key={p.id} className={cls} data-id={p.id} style={{ left: PADDING + at * ITEM, width: CELL_WIDTH }}>
                <button
                  className="strip-frame"
                  title={tr("插入到內文：{name}（{taken}）", { name: p.title || p.id, taken: takenLabel(p) })}
                  onMouseDown={keep}
                  onClick={() => onInsert(p.id)}
                >
                  <PhotoImage photo={p} size={640} />
                  {inBody.has(p.id) && <span className="strip-badge">{tr("內文")}</span>}
                  <RenderMark photo={p} />
                </button>
                <div className="strip-actions">
                  <button
                    className="strip-print"
                    disabled={fields === null || printed}
                    title={fields === null ? tr("frontmatter 有錯，表單關著") : printed ? tr("已經在文末印樣") : tr("加到文末印樣")}
                    onMouseDown={keep}
                    onClick={() => onPrint(p.id)}
                  >
                    {printed ? tr("✓ 印樣") : tr("＋ 印樣")}
                  </button>
                  <button
                    className="strip-cover"
                    disabled={fields === null || isCover}
                    title={fields === null ? tr("frontmatter 有錯，表單關著") : isCover ? tr("這張是封面") : tr("設為封面")}
                    onMouseDown={keep}
                    onClick={() => onCover(p.id)}
                  >
                    {isCover ? tr("✓ 封面") : tr("封面")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
