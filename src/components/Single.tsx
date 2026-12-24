import { tr } from "../i18n";
import { singleSize, type Photo } from "../library";
import { useWindowWidth } from "../hooks/useWindowWidth";
import { EditPanel } from "./EditPanel";
import type { PostUses } from "../postUse";
import { PhotoImage } from "./PhotoImage";
import { RenderMark } from "./RenderMark";
import type { SeriesBook } from "../series";
import type { Counts } from "../ipc/bindings";

const STRIP_REACH = 20;

interface Props {
  photos: readonly Photo[];
  photo: Photo;
  unpublished: ReadonlySet<string>;
  onSelect(id: string): void;
  onSaved(record: Photo): void;
  onRemoved(id: string): void;
  uses: PostUses;
  series: SeriesBook;
  stats: { counts: ReadonlyMap<string, Counts>; error: string | null };
}

export function Single({ photos, photo, unpublished, onSelect, onSaved, onRemoved, uses, series, stats }: Props) {
  const width = useWindowWidth();
  const at = photos.findIndex((p) => p.id === photo.id);
  const strip = photos.slice(Math.max(0, at - STRIP_REACH), at + STRIP_REACH + 1);
  return (
    <div className="single">
      <div className="single-main">
        <div className="stage">
          <div className="stage-photo" style={{ aspectRatio: `${photo.width} / ${photo.height}`, background: photo.color }}>
            <PhotoImage photo={photo} size={singleSize(width)} />
          </div>
        </div>
        <div className="single-side">
          <EditPanel key={photo.id} photo={photo} preview={false} onSaved={onSaved} onRemoved={onRemoved} uses={uses} photos={photos} series={series} stats={stats} />
          <p className="hint">{tr("← → 換張 · Esc 回格狀")}</p>
        </div>
      </div>
      <div className="strip">
        {strip.map((p) => {
          const cls = ["thumb", p.id === photo.id ? "current" : "", unpublished.has(p.id) ? "unpublished" : ""].filter(Boolean).join(" ");
          return (
            <div key={p.id} className={cls} data-id={p.id} style={{ aspectRatio: `${p.width} / ${p.height}`, background: p.color }} onClick={() => onSelect(p.id)}>
              <PhotoImage photo={p} size={640} />
              <RenderMark photo={p} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
