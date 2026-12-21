import { useState } from "react";
import { tr } from "../i18n";
import { useClipboard } from "../hooks/useClipboard";
import { useFlash } from "../hooks/useFlash";
import type { StatsApi } from "../hooks/useStats";

export function StatsKeySettings({ api }: { api: StatsApi }) {
  const [draft, setDraft] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const copy = useClipboard();
  const [copied, flashCopied] = useFlash(1500);

  const save = async (key: string) => {
    const failed = await api.setKey(key);
    setError(failed);
    if (failed === null) { setDraft(""); setFresh(null); }
  };
  const generate = async () => {
    setReplacing(false);
    const made = await api.generate();
    if ("key" in made) { setFresh(made.key); setError(null); } else setError(made.error);
  };

  return (
    <div className="stats-key">
      <div className="settings-label">{tr("瀏覽數金鑰")}</div>
      <p className="stats-key-state">{api.hasKey ? tr("已設定") : tr("未設定")}</p>
      <div className="stats-key-row">
        <input type="password" autoComplete="off" spellCheck={false} placeholder={tr("貼上金鑰")} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button disabled={draft.trim() === ""} onClick={() => void save(draft)}>{tr("儲存")}</button>
      </div>
      <div className="stats-key-row">
        {api.hasKey && !replacing && <button onClick={() => setReplacing(true)}>{tr("重新產生…")}</button>}
        {!api.hasKey && <button onClick={() => void generate()}>{tr("產生金鑰")}</button>}
        {api.hasKey && <button onClick={() => void save("")}>{tr("拿掉")}</button>}
      </div>
      {replacing && (
        <div className="stats-key-confirm">
          <p>{tr("會換掉現在的金鑰，Cloudflare 的 STATS_KEY 也要換成新的。")}</p>
          <button className="primary" onClick={() => void generate()}>{tr("產生新的金鑰")}</button>
          <button onClick={() => setReplacing(false)}>{tr("取消")}</button>
        </div>
      )}
      {fresh !== null && (
        <div className="stats-key-new">
          <code>{fresh}</code>
          <button onClick={() => void copy(fresh).then(flashCopied, (e: unknown) => setError(String(e)))}>{copied ? tr("已複製") : tr("複製")}</button>
          <p>{tr("貼到 Cloudflare Pages 的 STATS_KEY（Secret），再重新部署一次。這把金鑰只顯示這一次。")}</p>
        </div>
      )}
      {error !== null && <p className="error">{error}</p>}
    </div>
  );
}
