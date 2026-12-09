import { useState } from "react";
import { loadLang, tr } from "./i18n";
import { LANG_ORDER, langLabel, localeShort, switchLang, sysLang } from "./lang";
import { cleanName } from "./hello";
import { commands } from "./ipc/bindings";
import { useEventCount } from "./hooks/useEventCount";

export default function App() {
  const [name, setName] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const greeted = useEventCount("greeted");

  async function sendHello() {
    const n = cleanName(name);
    if (n === null) return;
    try {
      setReply(await commands.hello(n));
      setError("");
    } catch (e) {
      setReply("");
      setError(String(e));
    }
  }

  return (
    <main className="app">
      <div className="lang">
        <button className="lang-btn" title={tr("介面語言")} onClick={() => setMenu(!menu)}>🌐 {localeShort()}</button>
        {menu && (
          <ul className="lang-menu">
            {LANG_ORDER.map((l) => (
              <li key={l}>
                <button className={loadLang() === l ? "on" : ""} onClick={() => { setMenu(false); switchLang(l); }}>
                  {langLabel(l, sysLang())}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <h1>Contact Sheet</h1>
      <p className="sub">{tr("用這個範本快速開新的原型專案")}</p>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void sendHello(); }}>
        <input value={name} aria-label={tr("你的名字")} placeholder={tr("輸入名字")} onChange={(e) => setName(e.target.value)} />
        <button type="submit">{tr("打招呼")}</button>
      </form>
      {reply && <p className="reply">{reply}</p>}
      {error && <p className="error">{error}</p>}
      {greeted > 0 && <p className="greeted">{tr("後端事件：打過 {n} 次招呼", { n: greeted })}</p>}
    </main>
  );
}
