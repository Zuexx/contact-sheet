import { tr } from "../i18n";
import type { Candidate } from "../ipc/bindings";
import { fileName, importButton, outcomeOf, tallyEvents, type Choice, type Choices } from "../importPlan";
import type { ImportApi } from "../hooks/useImport";
import { useImportThumbnail, usePhotoImage } from "../hooks/usePhotoImage";

function Thumb({ url }: { url: string | null }) {
  return <div className="row-thumb">{url !== null && <img src={url} alt="" />}</div>;
}

function Existing({ id }: { id: string }) {
  return <Thumb url={usePhotoImage(id, 640)} />;
}

function Embedded({ source }: { source: string }) {
  return <Thumb url={useImportThumbnail(source)} />;
}

function thumbOf(c: Candidate) {
  switch (c.kind) {
    case "Duplicate": return <Existing id={c.id} />;
    case "New": return <Embedded source={c.source} />;
    case "DuplicateInBatch":
    case "Unsupported": return <Thumb url={null} />;
    default: {
      const _exhaustive: never = c;
      return _exhaustive;
    }
  }
}

function Pick({ api, source, choices, options }: { api: ImportApi; source: string; choices: Choices; options: readonly [Choice, string][] }) {
  return (
    <span className="seg" role="group">
      {options.map(([choice, label]) => (
        <button key={choice} className={choices[source] === choice ? "on" : ""} onClick={() => api.choose(source, choice)}>{label}</button>
      ))}
    </span>
  );
}

function status(c: Candidate): string {
  switch (c.kind) {
    case "New": return tr("新照片");
    case "Duplicate": return tr("已經匯入過（{date}）", { date: c.imported });
    case "DuplicateInBatch": return tr("這一批裡重複了，只匯入一次");
    case "Unsupported": return c.reason;
    default: {
      const _exhaustive: never = c;
      return _exhaustive;
    }
  }
}

function Review({ api }: { api: ImportApi }) {
  if (api.state.kind !== "review") return null;
  const { candidates, choices, source } = api.state;
  const button = importButton(candidates, choices);
  return (
    <>
      <h3>{tr("匯入 {n} 張照片", { n: candidates.length })}</h3>
      <div className="dlg-sub">{tr("來源：{source} · 原圖不會被移動或修改", { source })}</div>
      <div className="dlg-rows">
        {candidates.map((c) => (
          <div key={c.source} className={`dlg-row ${c.kind}`} data-source={fileName(c.source)}>
            {thumbOf(c)}
            <div className="grow">
              <div className="mono">{fileName(c.source)}</div>
              <div className={c.kind === "Unsupported" ? "row-status err" : "row-status"}>{status(c)}</div>
            </div>
            {c.kind === "Duplicate" && <Pick api={api} source={c.source} choices={choices} options={[["skip", tr("略過")], ["replace", tr("取代")]]} />}
            {c.kind === "New" && <Pick api={api} source={c.source} choices={choices} options={[["skip", tr("略過")], ["import", tr("新增")]]} />}
          </div>
        ))}
      </div>
      <div className="actions">
        <button onClick={api.close}>{tr("取消")}</button>
        <button className="primary" disabled={!button.enabled} onClick={() => void api.run()}>{tr("匯入 {n} 張", { n: button.count })}</button>
      </div>
    </>
  );
}

function Progress({ api }: { api: ImportApi }) {
  const s = api.state;
  if (s.kind !== "running" && s.kind !== "finished") return null;
  const tally = tallyEvents(s.events);
  const total = s.jobs.length;
  const unsupported = s.candidates.filter((c) => c.kind === "Unsupported");
  return (
    <>
      <h3>
        {s.kind === "running" && <span className="spinner" aria-hidden />}
        {s.kind === "running"
          ? tr("處理中 {done}／{total}", { done: tally.finished, total })
          : tr("匯入完成：{ok} 張成功、{failed} 張失敗", { ok: tally.ok, failed: tally.failed })}
      </h3>
      <div className="prog"><i style={{ width: `${total === 0 ? 100 : (tally.finished / total) * 100}%` }} /></div>
      <div className="dlg-rows">
        {s.jobs.map((job) => {
          const o = outcomeOf(s.events, job.source);
          if (o === null) return <div key={job.source} className="mono dim waiting">· {fileName(job.source)} · {tr("等待中")}</div>;
          if (o.kind === "Started") return <div key={job.source} className="mono busy"><span className="spinner" aria-hidden />{fileName(job.source)} · {tr("處理中…")}</div>;
          if (o.kind === "Done") return <div key={job.source} className="mono ok">✓ {fileName(job.source)} · {tr("已移除 metadata")}</div>;
          return <div key={job.source} className="mono err">✗ {fileName(job.source)} · {o.reason}</div>;
        })}
        {unsupported.map((c) => (
          <div key={c.source} className="mono err">✗ {fileName(c.source)} · {status(c)}</div>
        ))}
      </div>
      {s.kind === "finished" && s.summary.cancelled > 0 && (
        <div className="dlg-note">{tr("取消了 {n} 張，還沒處理的照片沒有寫進網站", { n: s.summary.cancelled })}</div>
      )}
      {s.kind === "finished" && s.summary.unknown_cameras.length > 0 && (
        <div className="dlg-note warn">
          {tr("不認得的機型：{models} → 補在 site/src/data/cameras.json", {
            models: s.summary.unknown_cameras.map((c) => `${c.model} (${c.make})`).join(", "),
          })}
        </div>
      )}
      <div className="actions">
        {s.kind === "running"
          ? <button disabled={s.cancelling} onClick={() => void api.cancel()}>{s.cancelling ? tr("取消中…") : tr("取消")}</button>
          : <button className="primary" onClick={api.close}>{tr("完成")}</button>}
      </div>
    </>
  );
}

export function ImportDialog({ api }: { api: ImportApi }) {
  const s = api.state;
  if (s.kind === "closed") return null;
  return (
    <div className="scrim">
      <div className="dlg import-dlg">
        {s.kind === "scanning" && <h3 className="scanning"><span className="spinner" aria-hidden />{tr("讀取 {source}…", { source: s.source })}</h3>}
        {s.kind === "failed" && (
          <>
            <h3>{tr("匯入失敗")}</h3>
            <p className="error">{s.error}</p>
            <div className="actions"><button onClick={api.close}>{tr("關閉")}</button></div>
          </>
        )}
        <Review api={api} />
        <Progress api={api} />
      </div>
    </div>
  );
}
