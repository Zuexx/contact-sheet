import { createRequire } from "node:module";
const require = createRequire(process.argv[2] + "/package.json");
const { chromium } = require("playwright-core");
const base = `http://localhost:${process.env.PORT}`;
const pages = process.argv.slice(3);
const browser = await chromium.launch();
for (const [label, w, h, slow] of [["phone 4G", 390, 844, true], ["desktop", 1440, 900, false]]) {
  for (const path of pages) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: slow ? 3 : 2 });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (slow) {
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    let bytes = 0, images = 0;
    cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; });
    cdp.on("Network.responseReceived", (e) => { if (e.type === "Image") images++; });
    await page.addInitScript(() => {
      window.__lcp = 0; window.__cls = 0; window.__lcpEl = "";
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__lcp = e.startTime; window.__lcpEl = e.element ? e.element.tagName + (e.url ? " " + e.url.split("/").slice(-2).join("/") : "") : ""; } }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(base + path, { waitUntil: "networkidle", timeout: 120000 });
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls, el: window.__lcpEl }));
    console.log(`${label.padEnd(8)} ${path.padEnd(38)} LCP ${(r.lcp / 1000).toFixed(2)}s  CLS ${r.cls.toFixed(3)}  ${(bytes / 1024).toFixed(0)} KB, ${images} images  LCP=${r.el}`);
    await ctx.close();
  }
}
await browser.close();
