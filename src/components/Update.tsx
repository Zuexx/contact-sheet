import { tr } from "../i18n";
import type { UpdateApi } from "../hooks/useUpdate";
import { notesList, progressText } from "../update";

export function UpdatePill({ api }: { api: UpdateApi }) {
  const { state } = api;
  if (state.kind === "idle") return null;
  return <button className="update-pill" onClick={api.show}>{tr("新版 {version}", { version: state.info.version })}</button>;
}

export function UpdateDialog({ api }: { api: UpdateApi }) {
  const { state } = api;
  if (!api.open || state.kind === "idle") return null;
  const downloading = state.kind === "downloading";
  const notes = notesList(state.info.notes);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !downloading) api.close(); }}>
      <div className="dlg update-dlg" role="dialog" aria-label={tr("更新 Contact Sheet")}>
        {downloading ? (
          <>
            <h3>{tr("正在更新到 {version}", { version: state.info.version })}</h3>
            <div className="update-bar"><i style={{ width: state.total ? `${Math.min(100, (state.done / state.total) * 100)}%` : "0%" }} /></div>
            <p className="dlg-sub">{tr("{progress}，裝好後會自動重新開啟", { progress: progressText(state.done, state.total) })}</p>
          </>
        ) : (
          <>
            <h3>{tr("有新版 Contact Sheet")}</h3>
            <p className="dlg-sub">{tr("目前 {current} → {next}", { current: state.info.current, next: state.info.version })}</p>
            {notes.length > 0 && <ul className="update-notes">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            {state.error !== undefined && <p className="error">{state.error}</p>}
            <div className="actions">
              <button onClick={api.close}>{tr("稍後")}</button>
              <button className="primary" onClick={api.install}>{state.error === undefined ? tr("更新並重新開啟") : tr("重試")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
