import { tr } from "../i18n";
import { LangMenu } from "./LangMenu";

export function FirstRun({ error, onPick }: { error: string | null; onPick(): void }) {
  return (
    <main className="first-run">
      <div className="first-run-lang"><LangMenu /></div>
      <h1>Contact Sheet</h1>
      <p>{tr("選你電腦上的 contact-sheet 資料夾（裡面要有 site/src/data/photos）。選一次就會記住，之後可以在設定裡換。")}</p>
      <button className="primary" onClick={onPick}>{tr("選擇資料夾…")}</button>
      {error !== null && <p className="error">{error}</p>}
    </main>
  );
}
