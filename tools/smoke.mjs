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
  ok(await page.locator(".rs-rail button").count() === 4, `${scheme}: 4 rail views (chat first)`);
  // top-level chat (opt-in extension) is the home page
  const M = ".rs-mainview:not([hidden])";
  ok(await page.locator(`${M} .rs-chat.main`).count() === 1, `${scheme}: chat opens in the main area`);
  ok(await page.locator(`${M} .rs-chat-ag`).count() === 3, `${scheme}: three agents shown`);
  await page.click(`${M} .rs-chat-in`);
  await page.keyboard.type("hi there"); await page.keyboard.press("Enter"); await page.waitForTimeout(250);
  ok(await page.locator(`${M} .rs-chat-turn .rs-chat-dots`).count() === 1, `${scheme}: thinking animation`);
  ok(await page.locator(`${M} .rs-chat-go.stop`).count() === 1, `${scheme}: send turns into stop`);
  await page.keyboard.type("second one"); await page.keyboard.press("Enter"); await page.waitForTimeout(100);
  ok(await page.locator(`${M} .rs-chat-m.user.queued`).count() === 1, `${scheme}: message sent while busy is queued`);
  await page.waitForSelector(`${M} .rs-chat-ask .yes`, {timeout: 5000});
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-chat.png")});
  ok(await page.locator(`${M} .rs-chat-ag.busy`).count() === 1, `${scheme}: busy agent marked`);
  await page.click(`${M} .rs-chat-ask .yes`);
  await page.waitForSelector(`${M} .rs-chat-ask .yes`, {timeout: 6000});   // queued message runs and asks again
  ok((await page.locator(`${M} .rs-chat-ans`).first().innerText()).includes("planner here"), `${scheme}: streamed answer after approval`);
  ok(await page.locator(`${M} .rs-chat-m.user.queued`).count() === 0, `${scheme}: queue drains`);
  await page.click(`${M} .rs-chat-ask button:not(.yes)`); await page.waitForTimeout(400);
  ok((await page.locator(`${M} .rs-cb.step .st.fail`).count()) >= 1, `${scheme}: reject marks step failed`);
  // collapsible blocks: thinking closes when done; several can be open
  const th = page.locator(`${M} .rs-cb.think`);
  ok(!(await th.first().evaluate(d => d.open)) && (await th.first().innerText()).includes("Thought for"), `${scheme}: thinking collapses when done`);
  await th.nth(0).locator("summary").click(); await th.nth(1).locator("summary").click();
  ok(await page.locator(`${M} details.rs-cb[open]`).count() >= 2, `${scheme}: many blocks open at once`);
  // paste: long text -> placeholder token; huge text -> .txt file
  await page.click(`${M} .rs-chat-in`);
  const paste = t => page.evaluate(([sel, t]) => { const dt = new DataTransfer(); dt.setData("text/plain", t);
    document.querySelector(sel + " .rs-chat-in").dispatchEvent(new ClipboardEvent("paste", {clipboardData: dt, bubbles: true, cancelable: true})); }, [M, t]);
  await paste(Array.from({length: 40}, (_, i) => "line " + i).join("\n"));
  ok(/\[Pasted text #1 \+40 lines\]/.test(await page.locator(`${M} .rs-chat-in`).inputValue()), `${scheme}: long paste becomes a placeholder`);
  await paste("x".repeat(120000)); await page.waitForTimeout(100);
  ok((await page.locator(`${M} .rs-chat-att .rs-chip`).innerText()).includes("pasted-2.txt"), `${scheme}: huge paste becomes a file`);
  // upload: image chip, 50 MB limit
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.setInputFiles(`${M} input[type=file]`, {name: "shot.png", mimeType: "image/png", buffer: png});
  ok(await page.locator(`${M} .rs-chat-att img`).count() === 1, `${scheme}: image attachment shows a thumbnail`);
  await page.evaluate(sel => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(51 * 1048576)], "big.bin"));
    document.querySelector(sel + " .rs-chat-box").dispatchEvent(new DragEvent("drop", {dataTransfer: dt, bubbles: true, cancelable: true})); }, M);
  ok((await page.locator(`${M} .rs-chat-err`).innerText()).includes("limit is 50.0 MB"), `${scheme}: file over 50 MB refused`);
  await page.waitForTimeout(800);
  // trust level + other agent: no approval needed, answer from coder
  await page.click(`${M} [data-c="trust"]`);
  ok((await page.locator(`${M} [data-c="trust"]`).innerText()).includes("Trust"), `${scheme}: trust level changes`);
  await page.click(`${M} [data-agent="coder"]`);
  await page.click(`${M} .rs-chat-go`); await page.waitForTimeout(2500);
  const last = page.locator(`${M} .rs-chat-turn`).last();
  ok((await last.locator(".rs-chat-who b").innerText()) === "coder" && (await last.locator(".rs-chat-ans").innerText()).includes("2 attachment"), `${scheme}: coder answers with attachments, no approval`);
  ok((await page.locator(`${M} .rs-chat-m.user`).last().innerText()).includes("[Pasted text #1 +40 lines]"), `${scheme}: sent message keeps the placeholder`);
  // goal loop
  await page.click(`${M} [data-c="goal"]`);
  await page.fill(`${M} [data-g="desc"]`, "finish the tasks"); await page.fill(`${M} [data-g="every"]`, "5"); await page.fill(`${M} [data-g="max"]`, "3");
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-chat-goal.png")});
  await page.click(`${M} [data-g="start"]`); await page.waitForTimeout(300);
  ok(await page.locator(`${M} .rs-chat-goalbar`).isVisible() && await page.locator(`${M} .rs-chat-m.user.goal`).count() === 1, `${scheme}: goal starts and sends cycle 1`);
  await page.click(`${M} [data-c="goalstop"]`);
  ok(await page.locator(`${M} .rs-chat-goalbar`).isHidden(), `${scheme}: goal stops`);
  await page.waitForTimeout(1500);
  ok((await page.locator('.rs-list [data-chat]').allInnerTexts()).some(x => x.includes("hi there")), `${scheme}: chat listed by first message`);
  await page.click('.rs-list [data-chat="new"]'); await page.waitForTimeout(150);
  ok(await page.locator(`${M} .rs-chat-empty`).count() === 1, `${scheme}: new chat is empty`);
  await page.click('.rs-list [data-chat]:has-text("hi there")'); await page.waitForTimeout(150);
  ok((await page.locator(`${M} .rs-chat-m.user`).first().innerText()) === "hi there", `${scheme}: switch back keeps history`);
  // back to an embedded page
  await page.click('[data-view="apps"]'); await page.click('[data-app="0"]'); await page.waitForTimeout(500);
  ok((await page.locator(".rs-marks i").count()) >= 3, `${scheme}: section marks on same-origin page`);
  await page.hover(".rs-marks i:nth-child(2)");
  await page.waitForTimeout(200);
  ok(await page.locator(".rs-marks i.hov").count() === 1 && (await page.locator(".rs-tip .foot").innerText()).includes("ago"), `${scheme}: section tip shows time`);
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-marks.png"), clip: {x: 0, y: 0, width: 760, height: 560}});
  // list resize
  const lb = await page.locator(".rs-lsplit").boundingBox();
  await page.mouse.move(lb.x + 3, lb.y + 200); await page.mouse.down(); await page.mouse.move(lb.x + 103, lb.y + 200, {steps: 5}); await page.mouse.up();
  const lw = (await page.locator(".rs-list").boundingBox()).width;
  ok(lw > 300 && lw < 360, `${scheme}: list edge drags wider (${Math.round(lw)}px)`);
  await page.dblclick(".rs-lsplit");
  await page.waitForTimeout(350);
  ok(Math.abs((await page.locator(".rs-list").boundingBox()).width - 232) < 3, `${scheme}: double-click resets list width`);
  // widgets
  ok((await page.locator('[data-w="perf"] .rs-wpill').innerText()).includes("CPU"), `${scheme}: perf widget pill`);
  await page.click('[data-w="agent"] .rs-wpill'); await page.waitForTimeout(200);
  ok((await page.locator('[data-w="agent"] .rs-wcard').innerText()).includes("Tokens today"), `${scheme}: agent widget detail card`);
  await page.click('[data-w="perf"] .rs-wpill'); await page.waitForTimeout(200);
  ok(await page.locator(".rs-w.open").count() === 1, `${scheme}: one widget card open at a time`);
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-widget.png"), clip: {x: 0, y: 0, width: 900, height: 300}});
  await page.mouse.click(700, 500); await page.waitForTimeout(150);
  ok(await page.locator(".rs-w.open").count() === 0, `${scheme}: click outside closes card`);
  // "+" new-tab menu with example kinds
  await page.click("[data-newtab]"); await page.waitForTimeout(150);
  const items = await page.locator('[data-rs="newmenu"] .rs-mi').allInnerTexts();
  ok(["Notes", "Terminal", "Preview", "Logs", "Timer", "README.md"].every(x => items.includes(x)), `${scheme}: + menu lists kinds (${items.join(", ")})`);
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-newtab.png")});
  await page.click('[data-rs="newmenu"] .rs-mi:has-text("Logs")'); await page.waitForTimeout(1600);
  ok((await page.locator(".rs-pane.on .rs-ex-logs").innerText()).includes("request"), `${scheme}: logs tab streams`);
  await page.click("[data-newtab]"); await page.click('[data-rs="newmenu"] .rs-mi:has-text("Notes")'); await page.waitForTimeout(150);
  await page.keyboard.type("hello notes");
  ok(await page.evaluate(() => localStorage.getItem("railshell-notes")) === "hello notes", `${scheme}: notes tab saves`);
  await page.click("[data-newtab]"); await page.keyboard.press("Escape");
  ok(await page.locator('[data-rs="newmenu"]').isHidden(), `${scheme}: Esc closes + menu`);
  // dock left / bottom / right
  await page.click('[data-rs="more"]'); await page.click('[data-dock="left"]'); await page.waitForTimeout(350);
  let rb = await page.locator(".rs-right").boundingBox(), mb = await page.locator(".rs-main").boundingBox();
  ok(rb.x < mb.x, `${scheme}: dock left puts panel left of page`);
  await page.click('[data-rs="more"]'); await page.click('[data-dock="bottom"]'); await page.waitForTimeout(350);
  rb = await page.locator(".rs-right").boundingBox(); mb = await page.locator(".rs-main").boundingBox();
  ok(rb.y > mb.y + mb.height - 2, `${scheme}: dock bottom puts panel under page`);
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-dock-bottom.png")});
  const sb = await page.locator(".rs-split").boundingBox();
  await page.mouse.move(sb.x + 200, sb.y + 3); await page.mouse.down(); await page.mouse.move(sb.x + 200, sb.y - 97, {steps: 5}); await page.mouse.up();
  const rb2 = await page.locator(".rs-right").boundingBox();
  ok(rb2.height - rb.height > 80, `${scheme}: bottom panel drags taller`);
  await page.click('[data-rs="more"]'); await page.click('[data-dock="right"]'); await page.waitForTimeout(350);
  rb = await page.locator(".rs-right").boundingBox(); mb = await page.locator(".rs-main").boundingBox();
  ok(rb.x > mb.x, `${scheme}: dock right restores`);
  // notifications
  ok((await page.locator('[data-rs="badge"]').innerText()) === "11", `${scheme}: badge counts unread`);
  await page.click('[data-rs="bell"]'); await page.waitForTimeout(150);
  ok(await page.locator(".rs-ni.stack").count() >= 3, `${scheme}: groups stack`);
  ok((await page.locator(".rs-nsec").allInnerTexts()).includes("THIS WEEK") || (await page.locator(".rs-nsec").allInnerTexts()).includes("This week"), `${scheme}: date sections`);
  if (scheme === "dark") await page.screenshot({path: path.join(OUT, "shell-notifications.png")});
  await page.click('.rs-ni.stack:has-text("spec-tool")'); await page.waitForTimeout(100);
  ok(await page.locator(".rs-ni.sub").count() === 4, `${scheme}: click group expands`);
  await page.fill('[data-rs="nsearch"]', "GPU"); await page.waitForTimeout(100);
  ok(await page.locator(".rs-ni").count() === 1, `${scheme}: search filters`);
  await page.click('.rs-ni:has-text("GPU")'); await page.waitForTimeout(200);
  ok((await page.locator('[data-rs="badge"]').innerText()) === "10" && await page.locator('[data-rs="ncard"]').isHidden(), `${scheme}: click marks read and opens`);
  await page.click('[data-rs="bell"]'); await page.click('[data-nact="read"]');
  ok(await page.locator('[data-rs="badge"]').isHidden(), `${scheme}: mark all read`);
  await page.keyboard.press("Escape");
  // notification arrow navigation
  await page.click('[data-rs="bell"]'); await page.waitForTimeout(150);
  await page.fill('[data-rs="nsearch"]', ""); await page.waitForTimeout(50);
  const firstNi = await page.locator(".rs-ni").first();
  await firstNi.focus();
  await page.keyboard.press("ArrowDown"); await page.waitForTimeout(50);
  ok(await page.evaluate(() => document.activeElement?.classList?.contains("rs-ni")), `${scheme}: arrow nav focuses next notification item`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(50);
  ok(await page.locator('[data-rs="ncard"]').isHidden(), `${scheme}: Escape closes notification card`);
  ok(await page.evaluate(() => document.activeElement?.dataset?.rs === "bell"), `${scheme}: Escape returns focus to bell`);
  // list splitter keyboard
  const lw0 = await page.evaluate(() => parseInt(getComputedStyle(document.querySelector(".rs-list-in")).width, 10));
  await page.locator('[data-rs="lsplit"]').focus();
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
  const lw1 = await page.evaluate(() => parseInt(getComputedStyle(document.querySelector(".rs-list-in")).width, 10));
  ok(lw1 > lw0 + 20, `${scheme}: lsplit ArrowRight widens list (${lw0} → ${lw1})`);
  await page.keyboard.press("Enter");
  const lw2 = await page.evaluate(() => parseInt(getComputedStyle(document.querySelector(".rs-list-in")).width, 10));
  ok(Math.abs(lw2 - 232) < 5, `${scheme}: lsplit Enter resets to default (${lw2})`);
  // focus mode
  await page.click('[data-rs="tFocus"]'); await page.waitForTimeout(350);
  ok(await page.locator(".rs-frame.nolist.noright").count() === 1, `${scheme}: focus hides list and panel`);
  await page.click('[data-rs="tFocus"]'); await page.waitForTimeout(350);
  ok(await page.locator(".rs-frame.nolist").count() === 0, `${scheme}: focus again restores`);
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
  await page.evaluate(() => { const s = JSON.parse(localStorage["railshell-demo"] || "{}"); delete s.mute; localStorage["railshell-demo"] = JSON.stringify(s); });
  await page.close();
}
const phone = await browser.newPage({viewport: {width: 390, height: 780}, colorScheme: "dark"});
await phone.goto(url); await phone.waitForTimeout(400);
const rail = await phone.locator(".rs-rail").boundingBox();
ok(rail && rail.y > 700, "phone: rail moves to the bottom");
ok(await phone.evaluate(() => { const f = document.querySelector(".rs-frame"); return !f.classList.contains("nolist") || getComputedStyle(document.querySelector(".rs-list")).boxShadow === "none"; }), "phone: closed drawer casts no shadow");
await phone.screenshot({path: path.join(OUT, "shell-phone.png")});
await browser.close(); srv.close();
ok(errors.filter(e => !e.startsWith("FAIL")).length === 0, "no page errors " + errors.join(" | "));
process.exit(errors.length ? 1 : 0);
