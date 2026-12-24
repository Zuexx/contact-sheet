import { useMemo, useRef, useState } from "react";
import { tr } from "../i18n";
import { CELL_GAP, columnsFor, layoutFlat, layoutRows, rowOf, visibleRows, type Photo } from "../library";
import { useElementSize } from "../hooks/useElementSize";
import { useKeepVisible } from "../hooks/useKeepVisible";
import { PhotoImage } from "./PhotoImage";
import { RenderMark } from "./RenderMark";
import { cellCamera } from "../renderInfo";

const PADDING = 18;
const LABEL_HEIGHT = 24;
const OVERSCAN = 3;

interface Props {
  photos: readonly Photo[];
  unpublished: ReadonlySet<string>;
  current: string | null;
  onSelect(id: string): void;
  onOpen(id: string): void;
  flat?: boolean;
}

export function Grid({ photos, unpublished, current, onSelect, onOpen, flat = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const size = useElementSize(box);
  const [scrollTop, setScrollTop] = useState(0);
  const inner = Math.max(0, size.width - PADDING * 2);
  const columns = columnsFor(inner);
  const cellWidth = (inner - CELL_GAP * (columns - 1)) / columns;
  const rowHeight = Math.round(cellWidth * 2 / 3 + LABEL_HEIGHT + CELL_GAP);
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const rows = useMemo(() => (flat ? layoutFlat : layoutRows)(photos, columns), [photos, columns, flat]);
  const view = visibleRows(rows, rowHeight, scrollTop, size.height, OVERSCAN);
  const currentRow = current === null ? -1 : rowOf(rows, current);
  useKeepVisible(box, currentRow === -1 ? null : view.tops[currentRow] + PADDING, rowHeight);

  const shown = size.height === 0 ? [] : rows.slice(view.first, view.last + 1);
  return (
    <div className={photos.length === 0 ? "grid empty" : "grid"} ref={box} onScroll={(e) => setScrollTop(Math.max(0, e.currentTarget.scrollTop - PADDING))}>
      {photos.length === 0 && <p className="empty-note">{tr("還沒有照片。按右上角的「匯入照片…」開始。")}</p>}
      <div className="grid-inner" style={{ height: view.total + PADDING * 2 }}>
        {shown.map((row, i) => {
          const at = view.first + i;
          const top = view.tops[at] + PADDING;
          if (row.kind === "day") return <div key={`d${row.date}`} className="day" style={{ top }}>{row.date}</div>;
          return (
            <div key={`c${row.ids[0]}`} className="cells" style={{ top, gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
              {row.ids.map((id) => {
                const p = byId.get(id);
                if (p === undefined) return null;
                const cls = ["cell", id === current ? "current" : "", unpublished.has(id) ? "unpublished" : ""].filter(Boolean).join(" ");
                return (
                  <div key={id} className={cls} data-id={id} onClick={() => onSelect(id)} onDoubleClick={() => onOpen(id)}>
                    <div className="frame" style={{ height: cellWidth * 2 / 3 }}><PhotoImage photo={p} size={640} /><RenderMark photo={p} /></div>
                    <div className="cell-label">{cellCamera(p)} · {p.title || "—"}</div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
