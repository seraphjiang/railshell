// Click through docs/mockups/*.html in headless Chromium; fail on any page error.
import { chromium } from "playwright";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const b = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
let bad = 0;
for (const [f, clicks] of [["v1-zones.html", ['[data-a="usage"]', '[data-i="1"]', '[data-t="2"]', "#vp"]],
                           ["v2-terminals-apps.html", ['[data-h="1"]', '[data-go]', '[data-v="apps"]', '[data-c="AI"]']],
                           ["v3-tabs.html", ['[data-term="box1"]', '[data-file="box2:~/site/index.html"]', '[data-mode="preview"]', '[data-new]', '[data-close="0"]']]]) {
  const p = await b.newPage({viewport: {width: 1200, height: 760}, colorScheme: "dark"});
  const errs = []; p.on("pageerror", e => errs.push(String(e)));
  await p.goto("file://" + path.join(ROOT, "docs/mockups", f));
  for (const c of clicks) await p.click(c);
  await p.screenshot({path: path.join(ROOT, "docs/img", "mockup-" + f.replace(".html", ".png"))});
  console.log(errs.length ? "FAIL" : "ok  ", f, errs.join(" | ")); bad += errs.length; await p.close();
}
await b.close(); process.exit(bad ? 1 : 0);
