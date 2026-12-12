import { useState, type ReactNode } from "react";
import { tr } from "../i18n";
import type { PostToolbarApi, ToolAction } from "../hooks/usePostToolbar";
import { INKS, linkTarget, type Ink } from "../postToolbar";

const MOD = /Mac/.test(navigator.userAgent) ? "⌘" : "Ctrl+";

interface Tool {
  key: string;
  action: ToolAction;
  label: string;
  shortcut?: string;
  face: ReactNode;
}

const icon = (path: string) => (
  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>
);

function tools(): Tool[][] {
  return [
    [
      { key: "bold", action: { kind: "inline", mark: "bold" }, label: tr("粗體"), shortcut: `${MOD}B`, face: <b>B</b> },
      { key: "italic", action: { kind: "inline", mark: "italic" }, label: tr("斜體"), shortcut: `${MOD}I`, face: <i className="tb-italic">I</i> },
      { key: "strike", action: { kind: "inline", mark: "strike" }, label: tr("刪除線"), face: <s>S</s> },
      { key: "code", action: { kind: "inline", mark: "code" }, label: tr("行內程式碼"), face: <span className="tb-mono">{"<>"}</span> },
    ],
    [
      { key: "h2", action: { kind: "line", mark: "h2" }, label: tr("大標題"), face: <span className="tb-h">H2</span> },
      { key: "h3", action: { kind: "line", mark: "h3" }, label: tr("中標題"), face: <span className="tb-h">H3</span> },
    ],
    [
      { key: "ul", action: { kind: "line", mark: "ul" }, label: tr("項目清單"), face: icon("M6 4h8M6 8h8M6 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01") },
      { key: "ol", action: { kind: "line", mark: "ol" }, label: tr("編號清單"), face: icon("M7 4h7M7 8h7M7 12h7M2 3l1-.5V6M2 9.5c.3-.6 1.7-.6 1.7.3 0 .6-1.7 1.3-1.7 2.2h1.8") },
      { key: "quote", action: { kind: "line", mark: "quote" }, label: tr("引言"), face: icon("M3 3v10M6.5 5h7M6.5 8h7M6.5 11h5") },
      { key: "rule", action: { kind: "rule" }, label: tr("分隔線"), face: icon("M2 8h12") },
    ],
  ];
}

function inkName(color: Ink): string {
  switch (color) {
    case "accent": return tr("橘紅");
    case "amber": return tr("琥珀黃");
    case "green": return tr("綠");
    case "dim": return tr("淡灰");
  }
}

const titleOf = (label: string, shortcut?: string) => (shortcut ? tr("{label}（{shortcut}）", { label, shortcut }) : label);

function LinkInput({ api }: { api: PostToolbarApi }) {
  const [url, setUrl] = useState("");
  const refused = url.trim() !== "" && linkTarget(url) === null;
  return (
    <div className="tb-link">
      <label htmlFor="post-link-url">{tr("網址")}</label>
      <input
        id="post-link-url"
        className="mono"
        autoFocus
        value={url}
        placeholder="https://"
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          if (e.key === "Enter") api.applyLink(url);
          else api.cancelLink();
        }}
      />
      <button className="primary" disabled={linkTarget(url) === null} onClick={() => api.applyLink(url)}>{tr("加上連結")}</button>
      <button onClick={api.cancelLink}>{tr("取消")}</button>
      {refused && <span className="error tb-link-note">{tr("要像 https://example.com、/posts/… 或 mailto:…")}</span>}
    </div>
  );
}

export function PostToolbar({ api, onPickPhoto }: { api: PostToolbarApi; onPickPhoto(): void }) {
  const keep = (e: { preventDefault(): void }) => e.preventDefault();
  return (
    <div className="post-toolbar" role="toolbar" aria-label={tr("格式")}>
      <div className="tb-row">
        {tools().map((group, i) => (
          <div className="tb-group" key={i}>
            {group.map((t) => (
              <button key={t.key} className={`tb tb-${t.key}`} title={titleOf(t.label, t.shortcut)} aria-label={t.label} onMouseDown={keep} onClick={() => api.run(t.action)}>
                {t.face}
              </button>
            ))}
          </div>
        ))}
        <div className="tb-group">
          <button className="tb tb-link-btn" title={titleOf(tr("連結"), `${MOD}K`)} aria-label={tr("連結")} onMouseDown={keep} onClick={api.openLink}>
            {icon("M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8")}
          </button>
        </div>
        <div className="tb-group">
          <button className="tb tb-photo" title={tr("插入圖片（從下面的照片條挑）")} aria-label={tr("插入圖片")} onMouseDown={keep} onClick={onPickPhoto}>
            {icon("M2 4h12v9H2zM2 11l3.5-3.5 3 3 2-2L14 12M10.5 6.5h.01")}
          </button>
        </div>
        <div className="tb-group tb-inks">
          {INKS.map((color) => (
            <button key={color} className={`tb tb-ink tb-ink-${color}`} title={tr("{color}的字（再按一次拿掉）", { color: inkName(color) })} aria-label={inkName(color)} onMouseDown={keep} onClick={() => api.run({ kind: "ink", color })}>
              <span className="tb-swatch" />
            </button>
          ))}
        </div>
      </div>
      {api.linking && <LinkInput api={api} />}
    </div>
  );
}
