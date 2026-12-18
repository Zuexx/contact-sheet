import { useState, type MouseEvent } from "react";
import { tr } from "../i18n";
import { commands, type Focus } from "../ipc/bindings";
import { DEFAULT_FOCUS, focusAt, objectPosition, showsWholePhoto } from "../focus";
import { usePhotoImage } from "../hooks/usePhotoImage";
import type { Photo } from "../library";

const PICKER_HEIGHT = 160;

interface Props {
  photo: Photo;
  onSaved(record: Photo): void;
}

export function FocusPicker({ photo, onSaved }: Props) {
  const url = usePhotoImage(photo.id, 640);
  const [focus, setFocus] = useState<Focus | undefined>(photo.focus);
  const [error, setError] = useState<string | null>(null);
  if (showsWholePhoto(photo)) return null;

  const save = (next: Focus | undefined) => {
    setFocus(next);
    commands.updateFocus(photo.id, next ?? null).then(
      (record) => { setError(null); onSaved(record); },
      (e: unknown) => setError(String(e)),
    );
  };
  const pick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) return;
    save(focusAt(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY));
  };

  const shown = focus ?? DEFAULT_FOCUS;
  const ratio = photo.width / photo.height;
  return (
    <div className="focus">
      <span className="focus-label">{tr("網站縮圖的焦點")}</span>
      <div className="focus-row">
        <button
          type="button"
          className="focus-picker"
          title={tr("點照片上要留在縮圖裡的地方")}
          style={{ width: `min(100%, ${Math.round(PICKER_HEIGHT * ratio)}px)`, aspectRatio: `${photo.width} / ${photo.height}`, background: photo.color }}
          onClick={pick}
        >
          {url !== null && <img src={url} alt="" draggable={false} />}
          <span className={focus === undefined ? "focus-dot auto" : "focus-dot"} style={{ left: `${shown.x}%`, top: `${shown.y}%` }} />
        </button>
        <div className="focus-crop" style={{ background: photo.color }}>
          {url !== null && <img src={url} alt="" draggable={false} style={{ objectPosition: objectPosition(focus) }} />}
        </div>
      </div>
      <div className="focus-status">
        <span className="dim">{focus === undefined ? tr("自動：偏上") : `${focus.x}%, ${focus.y}%`}</span>
        {focus !== undefined && <button type="button" className="focus-reset" onClick={() => save(undefined)}>{tr("改回自動")}</button>}
      </div>
      {error !== null && <p className="error">{tr("沒有存到：{error}", { error })}</p>}
    </div>
  );
}
