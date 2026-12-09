import { tr } from "../i18n";
import { openInBrowser } from "../ipc/native";
import type { Progress } from "../ipc/bindings";
import type { Phase } from "../publishFlow";

export const CI_MINUTES = 5;

function label(phase: Phase): string | null {
  switch (phase) {
    case "idle": return null;
    case "committing":
    case "pushing": return tr("發布中…");
    case "pushFailed": return tr("push 沒有成功");
    case "waitingCi": return tr("等 CI（約 {n} 分鐘）", { n: CI_MINUTES });
    case "ciFailed": return tr("CI 沒過");
    case "merged": return tr("已合併，部署中");
    case "live": return tr("已上線");
    default: {
      const _exhaustive: never = phase;
      return _exhaustive;
    }
  }
}

export function PublishStatus({ phase, progress }: { phase: Phase; progress: Progress | null }) {
  const text = label(phase);
  if (text === null) return null;
  const blind = progress?.checks.kind === "Unknown" && (phase === "waitingCi" || phase === "merged");
  const failedUrl = progress?.checks.kind === "Failed" ? progress.checks.url : null;
  return (
    <span className={`publish-status ${phase}`}>
      {text}
      {blind && <span className="dim"> · {tr("看不到 CI 狀態")}</span>}
      {phase === "ciFailed" && failedUrl !== null && (
        <button className="link" onClick={() => void openInBrowser(failedUrl)}>{tr("看結果")}</button>
      )}
    </span>
  );
}

const STEPS: { phase: Phase; text: () => string }[] = [
  { phase: "waitingCi", text: () => tr("等 CI（約 {n} 分鐘）", { n: CI_MINUTES }) },
  { phase: "merged", text: () => tr("已合併") },
  { phase: "live", text: () => tr("已上線") },
];

export function PublishSteps({ phase }: { phase: Phase }) {
  const at = STEPS.findIndex((s) => s.phase === phase);
  if (at === -1 && phase !== "ciFailed") return null;
  return (
    <div className="steps">
      {STEPS.map((s, i) => (
        <span key={s.phase} className={i < at || phase === "live" ? "step done" : i === at ? "step now" : "step"}>
          {i > 0 && " → "}{phase === "ciFailed" && i === 0 ? tr("CI 沒過") : s.text()}
        </span>
      ))}
    </div>
  );
}
