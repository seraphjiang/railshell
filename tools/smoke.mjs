// Smoke test of examples/static-demo in headless Chromium (Playwright).
// Usage: node tools/smoke.mjs   (serves the repo on 127.0.0.1 itself)
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = process.env.SMOKE_OUT || path.join(ROOT, "docs", "img");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css"};
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": types[path.extname(p)] || "application/octet-stream"}); fs.createReadStream(p).pipe(r);
}).listen(0, "127.0.0.1");
await new Promise(r => srv.once("listening", r));
const url = `http://127.0.0.1:${srv.address().port}/examples/static-demo/index.html`;
fs.mkdirSync(OUT, {recursive: true});

const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {});
const errors = [];
const ok = (c, m) => { if (!c) { errors.push(m); console.log("FAIL", m); } else console.log("ok  ", m); };
for (const scheme of ["dark", "light"]) {
  const page = await browser.newPage({viewport: {width: 1400, height: 820}, colorScheme: scheme});
  page.on("pageerror", e => errors.push(String(e)));
  await page.addInitScript(() => { window.__tones = 0; const f = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.__tones++; return f.call(this); }; });
  await page.goto(url);
  await page.waitForTimeout(400);
  ok(await page.locator(".rs-rail button").count() === 3, `${scheme}: 3 rail views`);
  ok((await page.locator(".rs-marks i").count()) >= 3, `${scheme}: section marks on same-origin page`);
  // terminal
  await page.click('[data-view="terminals"]');
  await page.click('[data-host="box1"]');
  await page.waitForTimeout(400);
  await page.keyboard.type("whoami\r");
  await page.waitForTimeout(200);
  ok((await page.locator(".rs-pane.on .xterm-rows").innerText()).includes("demo"), `${scheme}: terminal echoes`);
  let tones = await page.evaluate(() => window.__tones);
  await page.keyboard.type("bell\r");
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.__tones) > tones, `${scheme}: terminal bell plays a sound`);
  // file edit / preview / review
  await page.click('[data-view="files"]');
  await page.waitForTimeout(200);
  await page.click('[data-ffile="/home/demo/README.md"]');
  await page.waitForTimeout(300);
  await page.click(".rs-pane.on .cm-content");
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n- added by smoke test");
  ok(await page.locator(".rs-tab.on .rs-dirty").count() === 1, `${scheme}: dirty marker`);
  await page.click('.rs-pane.on [data-mode="preview"]');
  ok((await page.locator(".rs-pane.on .rs-md").innerText()).includes("added by smoke test"), `${scheme}: markdown preview`);
  await page.click('.rs-pane.on [data-mode="review"]');
  ok(await page.locator(".rs-pane.on .rs-frev .add").count() >= 1, `${scheme}: review shows the added line`);
  await page.screenshot({path: path.join(OUT, `shell-${scheme}.png`)});
  await page.click('.rs-pane.on [data-mode="edit"]');
  await page.click(".rs-pane.on .cm-content");
  tones = await page.evaluate(() => window.__tones);
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(200);
  ok(await page.locator(".rs-tab.on .rs-dirty").count() === 0, `${scheme}: Ctrl+S saves`);
  ok(await page.evaluate(() => window.__tones) - tones === 3, `${scheme}: save plays the chime`);
  // smooth hide
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Control+j");
  await page.waitForTimeout(400);
  ok(await page.locator(".rs-frame.nolist.noright").count() === 1, `${scheme}: Ctrl+B / Ctrl+J hide both panels`);
  // mute via Ctrl+K
  await page.click('[data-rs="cmd"]'); await page.keyboard.type("sound off"); await page.keyboard.press("Enter");
  tones = await page.evaluate(() => window.__tones);
  await page.click('[data-view="terminals"]'); await page.click('[data-host="box2"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__tones) === tones, `${scheme}: Ctrl+K sound off mutes`);
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) { const s = JSON.parse(localStorage[key] || "{}"); if ("mute" in s) { delete s.mute; localStorage[key] = JSON.stringify(s); } } });
  await page.close();
}
const phone = await browser.newPage({viewport: {width: 390, height: 780}, colorScheme: "dark"});
await phone.goto(url); await phone.waitForTimeout(400);
const rail = await phone.locator(".rs-rail").boundingBox();
ok(rail && rail.y > 700, "phone: rail moves to the bottom");
await phone.screenshot({path: path.join(OUT, "shell-phone.png")});
await browser.close(); srv.close();
ok(errors.filter(e => !e.startsWith("FAIL")).length === 0, "no page errors " + errors.join(" | "));
process.exit(errors.length ? 1 : 0);
