import type { Ctx } from "../harness.ts";
import { makeRepo, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, log }: Ctx) => {
  const photos = sixPhotos();
  await openRepo(makeRepo(photos));
  const [, second, third, fourth] = [...photos].sort((x, y) => y.taken.localeCompare(x.taken)).map((p) => p.id);

  await s.click(`.cell[data-id="${third}"]`);
  await s.wait(`.cell.current[data-id="${third}"]`);
  await shot("格狀");

  await s.keys("Enter");
  await s.wait(".single .edit .lcd", third);
  await s.wait(".single .stage img");
  await s.wait(`.strip .thumb.current[data-id="${third}"]`);
  log("Enter：進單張，還是同一張");
  await shot("單張");

  await s.keys("ArrowRight");
  await s.wait(".single .edit .lcd", fourth);
  await s.keys("ArrowLeft");
  await s.keys("ArrowLeft");
  await s.wait(".single .edit .lcd", second);
  log("← →：換張");

  await s.keys("Escape");
  await s.wait(`.cell.current[data-id="${second}"]`);
  log("Esc：回格狀，停在剛剛換到的那張");

  await s.click(".mode-switch button", "單張");
  await s.wait(".single .edit .lcd", second);
  await s.click(".mode-switch button", "格狀");
  await s.wait(`.cell.current[data-id="${second}"]`);
  log("工具列的切換鍵：目前這張不變");

  await s.exec(`document.querySelector(arguments[0]).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));`, `.cell[data-id="${fourth}"]`);
  await s.wait(".single .edit .lcd", fourth);
  log("雙擊：進那一張的單張");
};
