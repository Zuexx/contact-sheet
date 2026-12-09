import { createRequire } from "node:module";
const require = createRequire(process.argv[2] + "/package.json");
const { chromium } = require("playwright-core");
const [, , , port, ...paths] = process.argv;
const browser = await chromium.launch();
for (const [w, h] of [[390, 844], [1440, 900], [1024, 700]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  for (const path of paths) {
    await page.goto(`http://localhost:${port}${path}`, { waitUntil: "networkidle" });
    const r = await page.evaluate(() => { const b = document.querySelector(".single img").getBoundingClientRect(); const f = document.querySelector("figcaption").getBoundingClientRect(); return [b.x, b.y, b.width, b.height, f.x, f.y, f.width].map((n) => Math.round(n)).join(","); });
    console.log(`${w}x${h} ${path} ${r}`);
  }
  await page.close();
}
await browser.close();
