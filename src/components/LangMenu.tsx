import { useState } from "react";
import { loadLang, tr } from "../i18n";
import { LANG_ORDER, langLabel, localeShort, switchLang, sysLang } from "../lang";

export function LangMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="lang">
      <button className="lang-btn" title={tr("介面語言")} onClick={() => setOpen(!open)}>🌐 {localeShort()}</button>
      {open && (
        <ul className="lang-menu">
          {LANG_ORDER.map((l) => (
            <li key={l}>
              <button className={loadLang() === l ? "on" : ""} onClick={() => { setOpen(false); switchLang(l); }}>
                {langLabel(l, sysLang())}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
