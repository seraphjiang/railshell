/* railshell chat extension (opt-in). Load after src/railshell.js and BEFORE RailShell.mount():
 *
 *   RailShell.enableChat({
 *     place: "main",                 // "main" (default): Chats view in the rail + chat in ④.  "tab": a Chat tab kind.
 *     title: "Chat", placeholder: "Message…", tips: ["…"],
 *     agents: [{id: "a", name: "planner", send?}],   // one or more backends; each may have its own send()
 *     trust: "ask",                  // "ask" | "trust" | "yolo": ask = approve() shows Approve/Reject
 *     maxFileMB: 50,                 // per file and per message
 *     storageKey: "railshell-chat",  // conversations in localStorage; false = memory only
 *     async send(text, o) { ... },   // default backend, see below
 *   });
 *
 * send(text, o) gets:
 *   o.history      [{role: "user"|"bot", text}]
 *   o.attachments  [{kind: "file"|"image", name, size, type, file}]   (pasted big text arrives as a .txt file)
 *   o.agent, o.trust, o.signal (aborted on Stop)
 *   o.onThink(s)   stream "thinking" text (a collapsible block)
 *   o.onStep({id, title, detail, status: "run"|"ok"|"fail"})   tool steps; same id updates the step
 *   o.approve({id}) -> Promise<boolean>   asks the user when trust is "ask", else resolves true
 *   o.onToken(s)   stream the answer; or return a string
 *   o.goal         {cycle, max, stop()} when the message came from a goal loop
 *
 * With place "main", add "chat" to `views`. Open with shell.go("rs:chat/new") or "rs:chat/<id>".
 * All text is rendered as text (no HTML).
 */
(function (R) {
  "use strict";
  const I = {
    chat: R.svg('<path d="M4 5h16v11H9l-5 4z"/>'),
    send: R.svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    plus: R.svg('<path d="M12 5v14M5 12h14"/>'),
    clip: R.svg('<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>'),
    goal: R.svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12l7-7M16 5h3v3"/>'),
    shield: R.svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
    file: R.svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
    tool: R.svg('<path d="M14 7l3-3 3 3-3 3M17 4v0M4 20l9-9"/><path d="M10 4a4 4 0 0 0 5 5"/>'),
    brain: R.svg('<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 3 5 3 3 0 0 0 5 1V5a3 3 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-3 5 3 3 0 0 1-5 1"/>'),
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>',
  };
  const TRUST = {ask: "Ask", trust: "Trust", yolo: "YOLO"};
  const TRUST_TIP = {ask: "Ask before each tool call", trust: "Run tools without asking", yolo: "Run everything, no checks"};
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fmt = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const lines = s => s.split("\n").length;

  let css = false;
  function addCss() {
    if (css) return; css = true;
    const s = document.createElement("style");
    s.textContent = `.rs-chat{display:flex;flex-direction:column;height:100%;background:var(--rs-bg);position:relative}
.rs-chat-agents{display:flex;gap:6px;flex-wrap:wrap;padding:10px 16px 0}
.rs-chat-agents[hidden]{display:none}
.rs-chat .rs-chat-ag{display:flex;align-items:center;gap:6px;padding:3px 10px;border:1px solid var(--rs-line);border-radius:999px;font-size:12px;color:var(--rs-muted);background:var(--rs-card)}
.rs-chat .rs-chat-ag.on{border-color:var(--rs-accent);color:var(--rs-fg)}
.rs-chat-ag i{width:7px;height:7px;border-radius:50%;background:var(--rs-muted)}
.rs-chat-ag.busy i{background:var(--rs-warn);animation:rs-chat-p 1s infinite}
.rs-chat-ag em{font-style:normal;font-size:10px;padding:0 5px;border-radius:6px;background:var(--rs-hover)}
@keyframes rs-chat-p{50%{opacity:.3}}
.rs-chat-log{flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:14px}
.rs-chat.main .rs-chat-log,.rs-chat.main .rs-chat-box,.rs-chat.main .rs-chat-goalbar,.rs-chat.main .rs-chat-agents{width:calc(100% - 32px);max-width:820px;margin-left:auto;margin-right:auto;box-sizing:border-box}
.rs-chat.main .rs-chat-agents{padding-left:0;padding-right:0}
.rs-chat-empty{margin:auto;color:var(--rs-muted);text-align:center}
.rs-chat-m{max-width:85%;white-space:pre-wrap;word-break:break-word;line-height:1.55;font-size:13px}
.rs-chat.main .rs-chat-m,.rs-chat.main .rs-chat-ans{font-size:14px}
.rs-chat-m.user{align-self:flex-end;background:var(--rs-accent-bg);color:var(--rs-fg);padding:8px 12px;border-radius:14px 14px 4px 14px}
.rs-chat-m.user.goal{border:1px dashed var(--rs-accent)}
.rs-chat-m.user.queued{opacity:.6;animation:rs-chat-q 1.4s infinite ease-in-out}
.rs-chat-m.user.queued::after{content:"queued";display:block;font-size:10px;color:var(--rs-muted);text-align:right;margin-top:2px}
@keyframes rs-chat-q{50%{opacity:.35}}
.rs-chat-m.user.sending{animation:rs-chat-in 260ms var(--rs-ease,ease-out)}
@keyframes rs-chat-in{from{transform:translateY(8px);opacity:0}}
.rs-chat-matt{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.rs-chat-turn{align-self:stretch;display:flex;flex-direction:column;gap:6px}
.rs-chat-who{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--rs-muted)}
.rs-chat-who b{color:var(--rs-fg);font-weight:600}
.rs-chat-dots{display:inline-flex;gap:3px}.rs-chat-dots i{width:6px;height:6px;border-radius:50%;background:var(--rs-muted);animation:rs-chat-b 1s infinite ease-in-out}
.rs-chat-dots i:nth-child(2){animation-delay:.15s}.rs-chat-dots i:nth-child(3){animation-delay:.3s}
@keyframes rs-chat-b{0%,80%,100%{opacity:.3;transform:none}40%{opacity:1;transform:translateY(-3px)}}
.rs-chat-tip{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rs-chat-who{min-width:0}
.rs-chat-tip b{color:var(--rs-accent);font-weight:500;margin-right:4px}
.rs-cb{border:1px solid var(--rs-line);border-radius:10px;background:var(--rs-card);font-size:12px}
.rs-cb>summary{display:flex;align-items:center;gap:8px;padding:6px 10px;cursor:pointer;color:var(--rs-muted);list-style:none}
.rs-cb>summary::-webkit-details-marker{display:none}
.rs-cb>summary::after{content:"›";margin-left:auto;transition:transform 150ms}
.rs-cb[open]>summary::after{transform:rotate(90deg)}
.rs-cb>summary svg{width:14px;height:14px}
.rs-cb>summary b{color:var(--rs-fg);font-weight:500}
.rs-cb pre{margin:0;padding:8px 12px 10px;white-space:pre-wrap;word-break:break-word;color:var(--rs-muted);font:12px/1.5 ui-monospace,Menlo,monospace;max-height:260px;overflow:auto;border-top:1px solid var(--rs-line)}
.rs-cb .st{font-size:10px;padding:1px 6px;border-radius:6px;background:var(--rs-hover)}
.rs-cb .st:empty,.rs-cb pre:empty{display:none}
.rs-cb .st.run{color:var(--rs-warn)}.rs-cb .st.ok{color:var(--rs-ok)}.rs-cb .st.fail{color:var(--rs-bad)}.rs-cb .st.wait{color:var(--rs-accent)}
.rs-chat-ask{display:flex;gap:8px;padding:8px 12px;border-top:1px solid var(--rs-line);align-items:center;color:var(--rs-fg)}
.rs-chat-ask span{flex:1}
.rs-chat .rs-chat-ask button{padding:4px 12px;border-radius:7px;border:1px solid var(--rs-line);color:var(--rs-fg)}
.rs-chat .rs-chat-ask button.yes{background:var(--rs-accent);border-color:var(--rs-accent);color:var(--rs-bg)}
.rs-chat-ans{white-space:pre-wrap;word-break:break-word;line-height:1.6;font-size:13px;color:var(--rs-fg)}
.rs-chat-ans.err{color:var(--rs-bad)}
.rs-chat-ans.stream::after{content:"▍";animation:rs-chat-p .9s infinite;color:var(--rs-accent)}
.rs-chat-goalbar{display:flex;align-items:center;gap:10px;margin:0 12px 8px;padding:6px 10px;border:1px solid var(--rs-accent);border-radius:10px;font-size:12px;color:var(--rs-fg);background:var(--rs-accent-bg)}
.rs-chat-goalbar[hidden]{display:none}
.rs-chat-goalbar span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rs-chat .rs-chat-goalbar button{padding:2px 10px;border-radius:6px;border:1px solid var(--rs-line);color:var(--rs-fg)}
.rs-chat-box{position:relative;box-sizing:border-box;margin:0 12px 12px;border:1px solid var(--rs-line);border-radius:14px;background:var(--rs-card);padding:10px 12px 8px;transition:border-color 120ms}
.rs-chat.main .rs-chat-box{margin-bottom:20px;box-shadow:0 8px 24px rgb(0 0 0/.18)}
.rs-chat-box:focus-within,.rs-chat-box.drop{border-color:var(--rs-accent)}
.rs-chat-err{color:var(--rs-bad);font-size:12px;margin-bottom:6px}.rs-chat-err[hidden]{display:none}
.rs-chat-att{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}.rs-chat-att:empty{display:none}
.rs-chip{position:relative;display:flex;align-items:center;gap:8px;max-width:240px;padding:4px 8px 4px 4px;border:1px solid var(--rs-line);border-radius:9px;background:var(--rs-bg);font-size:12px;overflow:hidden}
.rs-chip img,.rs-chip .ic{width:32px;height:32px;border-radius:6px;object-fit:cover;flex:none;display:grid;place-items:center;background:var(--rs-hover);color:var(--rs-muted)}
.rs-chip .ic svg{width:16px;height:16px}
.rs-chip .nm{min-width:0;display:flex;flex-direction:column}.rs-chip .nm b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rs-chip .nm small{color:var(--rs-muted)}
.rs-chip .bar{position:absolute;left:0;bottom:0;height:2px;background:var(--rs-accent);transition:width 120ms}
.rs-chat .rs-chip .x{width:18px;height:18px;border-radius:50%;color:var(--rs-muted);flex:none}.rs-chip .x:hover{background:var(--rs-hover);color:var(--rs-fg)}
.rs-chat-in{width:100%;border:0;outline:none;resize:none;background:transparent;color:var(--rs-fg);font-family:inherit;font-size:13px;line-height:1.5;max-height:200px}
.rs-chat.main .rs-chat-in{font-size:14px}
.rs-chat-in:focus,.rs-chat-in:focus-visible{outline:none;box-shadow:none}
.rs-chat-in::placeholder{color:var(--rs-muted)}
.rs-chat-bar{display:flex;align-items:center;gap:4px;margin-top:6px;font-size:12px;color:var(--rs-muted)}
.rs-chat-bar .sp{flex:1;padding-left:6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rs-chat-tb{height:28px;min-width:28px;padding:0 6px;border-radius:7px;display:flex;align-items:center;gap:5px;color:var(--rs-muted)}
.rs-chat-tb:hover,.rs-chat-tb.on{background:var(--rs-hover);color:var(--rs-fg)}
.rs-chat-tb svg{width:16px;height:16px}
.rs-chat-tb.trust-trust{color:var(--rs-ok)}.rs-chat-tb.trust-yolo{color:var(--rs-bad)}
.rs-chat .rs-chat-go{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--rs-accent);color:var(--rs-bg)}
.rs-chat .rs-chat-go:disabled{opacity:.4}.rs-chat .rs-chat-go.stop{background:var(--rs-bad)}
.rs-chat-pop{position:absolute;left:0;bottom:calc(100% + 8px);width:min(460px,100%);z-index:20;background:var(--rs-card);border:1px solid var(--rs-line);border-radius:14px;box-shadow:0 14px 36px rgb(0 0 0/.3);padding:14px 16px;font-size:13px;color:var(--rs-fg)}
.rs-chat-pop[hidden]{display:none}
.rs-chat-pop h4{margin:0 0 10px;display:flex;align-items:center;gap:8px;font-size:14px}.rs-chat-pop h4 svg{width:16px;height:16px}
.rs-chat-pop h4 button{margin-left:auto;color:var(--rs-muted);width:24px;height:24px;border-radius:6px}
.rs-chat-warn{padding:8px 10px;border:1px solid var(--rs-warn);border-radius:9px;color:var(--rs-warn);background:color-mix(in srgb,var(--rs-warn) 10%,transparent);font-size:12px;margin-bottom:10px}
.rs-chat-pop p{margin:0 0 10px;color:var(--rs-muted);font-size:12px}
.rs-chat-pop label{display:block;color:var(--rs-muted);font-size:12px;margin:8px 0 4px}
.rs-chat-pop textarea,.rs-chat-pop input[type=number]{width:100%;box-sizing:border-box;font:13px/1.5 ui-monospace,Menlo,monospace;color:var(--rs-fg);background:var(--rs-bg);border:1px solid var(--rs-line);border-radius:9px;padding:8px 10px}
.rs-chat-pop textarea{min-height:110px;resize:vertical}
.rs-chat-pop .row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rs-chat-pop .foot{display:flex;align-items:center;margin-top:12px;gap:8px;font-size:12px;color:var(--rs-muted)}
.rs-chat-pop .foot label{display:flex;align-items:center;gap:6px;margin:0;flex:1}
@media (prefers-reduced-motion:reduce){.rs-chat-dots i,.rs-chat-m.user.queued,.rs-chat-ag.busy i,.rs-chat-ans.stream::after,.rs-chat-m.user.sending{animation:none}}`;
    document.head.appendChild(s);
  }

  R.enableChat = function (opt) {
    if (!opt || (typeof opt.send !== "function" && !(opt.agents || []).every(a => typeof a.send === "function"))) throw new Error("enableChat needs send()");
    addCss();
    const tips = opt.tips || [], title = opt.title || "Chat";
    const MAX = (opt.maxFileMB || 50) * 1048576, TOKEN_CHARS = opt.pasteTokenChars || 800, TOKEN_LINES = opt.pasteTokenLines || 12, FILE_CHARS = opt.pasteFileChars || 100000;
    const agents = opt.agents && opt.agents.length ? opt.agents : [{id: "default", name: opt.agentName || "Assistant"}];
    const key = opt.storageKey === false ? null : opt.storageKey || "railshell-chat";

    let convs = [];
    try { if (key) convs = JSON.parse(localStorage.getItem(key) || "[]"); } catch (_) { convs = []; }
    const store = () => { if (key) try { localStorage.setItem(key, JSON.stringify(convs.slice(-50))); } catch (_) {} };
    const newConv = () => { const c = {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: "New chat", updated: Date.now(), history: []}; convs.push(c); store(); return c; };
    const getConv = id => convs.find(c => c.id === id);

    function mountChat(el, ctx, conv, main, onChange) {
      el.innerHTML = `<div class="rs-chat${main ? " main" : ""}"><div class="rs-chat-agents" hidden></div><div class="rs-chat-log" role="log" aria-live="polite"></div>
        <div class="rs-chat-goalbar" hidden><span></span><button data-c="goalstop">Stop goal</button></div>
        <div class="rs-chat-box"><div class="rs-chat-pop" role="dialog" aria-label="Set a goal" hidden></div><div class="rs-chat-err" role="alert" hidden></div><div class="rs-chat-att"></div>
        <textarea class="rs-chat-in" rows="2" aria-label="Message"></textarea>
        <div class="rs-chat-bar"><button class="rs-chat-tb" data-c="attach" title="Attach files (max ${opt.maxFileMB || 50} MB)" aria-label="Attach files">${I.clip}</button>
          <button class="rs-chat-tb" data-c="goal" title="Set a goal" aria-label="Set a goal">${I.goal}</button>
          <button class="rs-chat-tb" data-c="trust"></button>
          <span class="sp"></span><button class="rs-chat-go" data-c="go" aria-label="Send" disabled>${I.send}</button></div>
        <input type="file" multiple hidden></div></div>`;
      const $ = s => el.querySelector(s), log = $(".rs-chat-log"), input = $(".rs-chat-in"), go = $(".rs-chat-go"), box = $(".rs-chat-box");
      const st = {busy: {}, queue: {}, agent: agents.some(a => a.id === conv.agent) ? conv.agent : agents[0].id, trust: TRUST[conv.trust] ? conv.trust : TRUST[opt.trust] ? opt.trust : "ask",
        att: [], pastes: {}, pasteN: 0, goal: null, urls: [], timers: new Set(), input};
      input.placeholder = opt.placeholder || "Message…";
      $(".sp").textContent = opt.hint || "Enter to send · Shift+Enter new line · paste or drop files";
      const agentOf = id => agents.find(a => a.id === id) || agents[0];
      const saveConv = () => { conv.updated = Date.now(); store(); if (onChange) onChange(); };
      const err = msg => { const e = $(".rs-chat-err"); e.textContent = msg; e.hidden = !msg; if (msg) { clearTimeout(st.errT); st.errT = setTimeout(() => { e.hidden = true; }, 5000); } };
      const empty = () => { if (!log.children.length) log.appendChild(h("div", "rs-chat-empty", opt.empty || "Ask anything.")); };
      const unempty = () => { const e = log.querySelector(".rs-chat-empty"); if (e) e.remove(); };
      const scroll = () => { log.scrollTop = log.scrollHeight; };

      /* ---- agents strip + trust chip ---- */
      function drawAgents() {
        const bar = $(".rs-chat-agents"); bar.hidden = agents.length < 2; if (bar.hidden) return;
        bar.innerHTML = "";
        agents.forEach(a => { const b = h("button", "rs-chat-ag" + (a.id === st.agent ? " on" : "") + (st.busy[a.id] ? " busy" : ""));
          b.dataset.agent = a.id; b.title = st.busy[a.id] ? "thinking" : "idle"; b.append(h("i"), h("span", "", a.name));
          const q = (st.queue[a.id] || []).length; if (q) b.append(h("em", "", "+" + q)); bar.appendChild(b); });
      }
      function drawTrust() { const b = $('[data-c="trust"]'); b.className = "rs-chat-tb trust-" + st.trust; b.innerHTML = I.shield; b.append(h("span", "", TRUST[st.trust])); b.title = TRUST_TIP[st.trust] + " (click to change)"; }
      function updateGo() {
        const busy = !!st.busy[st.agent], has = !!input.value.trim() || st.att.length > 0;
        if (busy && !has) { go.classList.add("stop"); go.innerHTML = I.stop; go.setAttribute("aria-label", "Stop"); go.disabled = false; }
        else { go.classList.remove("stop"); go.innerHTML = I.send; go.setAttribute("aria-label", busy ? "Queue message" : "Send"); go.disabled = !has; }
      }

      /* ---- attachments ---- */
      const attBytes = () => st.att.reduce((n, a) => n + a.size, 0);
      function addFile(file) {
        if (file.size > MAX) return err(`${file.name} is ${fmt(file.size)}. The limit is ${fmt(MAX)}.`);
        if (attBytes() + file.size > MAX) return err(`Attachments would be ${fmt(attBytes() + file.size)}. The limit is ${fmt(MAX)} per message.`);
        const a = {id: Math.random().toString(36).slice(2), kind: /^image\//.test(file.type) ? "image" : "file", name: file.name || "pasted", size: file.size, type: file.type, file, progress: 0};
        if (a.kind === "image") { a.url = URL.createObjectURL(file); st.urls.push(a.url); }
        st.att.push(a); drawAtt(); updateGo();
        const total = 300 + Math.min(4000, file.size / 5e6 * 1000);   // mock upload: about 5 MB/s
        const t0 = Date.now(), tm = setInterval(() => { a.progress = Math.min(1, (Date.now() - t0) / total); drawAtt(); if (a.progress >= 1) { clearInterval(tm); st.timers.delete(tm); } }, 80);
        st.timers.add(tm);
      }
      function chip(a, removable) {
        const c = h("div", "rs-chip"); c.title = `${a.name} · ${fmt(a.size)}`;
        if (a.url) { const im = h("img"); im.src = a.url; im.alt = a.name; c.appendChild(im); } else { const ic = h("span", "ic"); ic.innerHTML = I.file; c.appendChild(ic); }
        const nm = h("span", "nm"); nm.append(h("b", "", a.name), h("small", "", a.progress != null && a.progress < 1 ? `uploading ${Math.round(a.progress * 100)}%` : fmt(a.size))); c.appendChild(nm);
        if (a.progress != null && a.progress < 1) { const b = h("span", "bar"); b.style.width = Math.round(a.progress * 100) + "%"; c.appendChild(b); }
        if (removable) { const x = h("button", "x", "×"); x.dataset.rm = a.id; x.setAttribute("aria-label", "Remove " + a.name); c.appendChild(x); }
        return c;
      }
      function drawAtt() { const w = $(".rs-chat-att"); w.innerHTML = ""; st.att.forEach(a => w.appendChild(chip(a, true))); }
      $(".rs-chat-att").addEventListener("click", e => { const x = e.target.closest("[data-rm]"); if (!x) return;
        const a = st.att.find(y => y.id === x.dataset.rm); if (a && a.url) URL.revokeObjectURL(a.url); st.att = st.att.filter(y => y.id !== x.dataset.rm); drawAtt(); updateGo(); });
      input.addEventListener("paste", e => {
        const cd = e.clipboardData; if (!cd) return;
        const files = [...cd.files]; if (files.length) { e.preventDefault(); files.forEach(addFile); return; }
        const t = cd.getData("text/plain"); if (!t) return;
        if (t.length > FILE_CHARS) { e.preventDefault(); st.pasteN++; addFile(new File([t], `pasted-${st.pasteN}.txt`, {type: "text/plain"})); return; }
        if (t.length > TOKEN_CHARS || lines(t) > TOKEN_LINES) {
          e.preventDefault(); st.pasteN++;
          const tok = `[Pasted text #${st.pasteN} +${lines(t)} lines]`; st.pastes[tok] = t;
          input.setRangeText(tok, input.selectionStart, input.selectionEnd, "end"); input.dispatchEvent(new Event("input"));
        }
      });
      const expand = s => s.replace(/\[Pasted text #\d+ \+\d+ lines\]/g, m => st.pastes[m] != null ? st.pastes[m] : m);
      box.addEventListener("dragover", e => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); box.classList.add("drop"); } });
      box.addEventListener("dragleave", () => box.classList.remove("drop"));
      box.addEventListener("drop", e => { box.classList.remove("drop"); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); } });
      const picker = $('input[type=file]');
      picker.addEventListener("change", () => { [...picker.files].forEach(addFile); picker.value = ""; });

      /* ---- render turns ---- */
      function userEl(m, cls) {
        const d = h("div", "rs-chat-m user" + (m.goal ? " goal" : "") + (cls ? " " + cls : ""), m.text);
        if (m.att && m.att.length) { const w = h("div", "rs-chat-matt"); m.att.forEach(a => w.appendChild(chip(a, false))); d.appendChild(w); }
        unempty(); log.appendChild(d); scroll(); return d;
      }
      function block(kind, parent) {
        const d = h("details", "rs-cb " + kind), s = h("summary"); s.innerHTML = kind === "think" ? I.brain : I.tool;
        const b = h("b"), stt = h("span", "st"), pre = h("pre"); s.append(b, stt); d.append(s, pre); parent.appendChild(d);
        return {d, b, st: stt, pre};
      }
      function botEl(m) {
        const turn = h("div", "rs-chat-turn"), who = h("div", "rs-chat-who");
        who.append(h("b", "", agentOf(m.agent).name)); turn.appendChild(who);
        const blocks = h("div"); blocks.style.cssText = "display:flex;flex-direction:column;gap:6px"; turn.appendChild(blocks);
        const ans = h("div", "rs-chat-ans" + (m.err ? " err" : ""), m.text || ""); turn.appendChild(ans);
        const r = {turn, who, blocks, ans, think: null, steps: {}};
        if (m.think) { r.think = block("think", blocks); r.think.b.textContent = m.thinkMs ? `Thought for ${Math.max(1, Math.round(m.thinkMs / 1000))}s` : "Thinking"; r.think.pre.textContent = m.think; }
        (m.steps || []).forEach(sp => { const b = block("step", blocks); b.b.textContent = sp.title; b.st.textContent = sp.status; b.st.className = "st " + sp.status; b.pre.textContent = sp.detail || ""; });
        unempty(); log.appendChild(turn); scroll(); return r;
      }
      conv.history.forEach(m => m.role === "user" ? userEl(m) : botEl(Object.assign({}, m, m.role === "bot err" ? {err: true} : {})));
      empty();

      /* ---- send / queue / run ---- */
      function submit(text, goal) {
        const raw = text != null ? text : input.value;
        if (!raw.trim() && !st.att.length && text == null) return;
        if (text == null && st.att.some(a => a.progress < 1)) return err("Wait for uploads to finish.");
        const att = text == null ? st.att.map(a => ({kind: a.kind, name: a.name, size: a.size, type: a.type, file: a.file, url: a.url})) : [];
        const msg = {role: "user", text: raw.trim() || "(attachments)", full: expand(raw.trim()), att, goal: goal || null, agent: st.agent};
        if (text == null) { input.value = ""; st.att = []; st.pastes = {}; drawAtt(); grow(); }
        if (conv.title === "New chat") conv.title = msg.text.slice(0, 40);
        conv.history.push({role: "user", text: msg.text, att: att.map(a => ({kind: a.kind, name: a.name, size: a.size})), goal: !!goal});
        saveConv();
        const busy = !!st.busy[msg.agent];
        msg.el = userEl(msg, busy ? "queued" : "sending");
        if (busy) { (st.queue[msg.agent] = st.queue[msg.agent] || []).push(msg); drawAgents(); }
        else run(msg);
        updateGo();
      }
      async function run(msg) {
        const aid = msg.agent, agent = agentOf(aid), ac = new AbortController();
        st.busy[aid] = ac; msg.el.classList.remove("queued"); drawAgents(); updateGo();
        const rec = {role: "bot", agent: aid, text: "", think: "", thinkMs: 0, steps: []};
        const v = botEl(rec);
        const dots = h("span", "rs-chat-dots"); dots.append(h("i"), h("i"), h("i"));
        const status = h("span", "", "Thinking…"), tip = h("span", "rs-chat-tip"); v.who.append(dots, status, tip);
        let ti = 0; const showTip = () => { tip.textContent = ""; if (!tips.length) return; tip.append(h("b", "", "Tip:"), tips[ti++ % tips.length]); };
        showTip(); const tipT = setInterval(showTip, 6000); st.timers.add(tipT);
        const t0 = Date.now(); let thinkStart = 0;
        const done = () => { dots.remove(); tip.remove(); clearInterval(tipT); st.timers.delete(tipT); };
        const onThink = s => { if (ac.signal.aborted) return; if (!v.think) { v.think = block("think", v.blocks); v.think.d.open = true; v.think.b.textContent = "Thinking"; thinkStart = Date.now(); }
          rec.think += s; v.think.pre.textContent = rec.think; v.think.pre.scrollTop = v.think.pre.scrollHeight; scroll(); };
        const endThink = () => { if (v.think && !rec.thinkMs) { rec.thinkMs = Date.now() - thinkStart; v.think.b.textContent = `Thought for ${Math.max(1, Math.round(rec.thinkMs / 1000))}s`; v.think.d.open = false; } };
        const onStep = sp => { if (ac.signal.aborted || !sp) return; endThink();
          let b = v.steps[sp.id]; if (!b) { b = v.steps[sp.id] = block("step", v.blocks); b.data = {title: "", detail: "", status: "run"}; rec.steps.push(b.data); }
          Object.assign(b.data, Object.fromEntries(Object.entries(sp).filter(([k]) => k !== "id")));
          b.b.textContent = b.data.title; b.st.textContent = b.data.status; b.st.className = "st " + b.data.status; b.pre.textContent = b.data.detail || ""; status.textContent = b.data.title; scroll(); };
        const approve = sp => {
          if (st.trust !== "ask") return Promise.resolve(true);
          const b = v.steps[sp.id] || (onStep({id: sp.id, title: sp.title || "Tool call", status: "wait"}), v.steps[sp.id]);
          b.st.textContent = "wait"; b.st.className = "st wait"; b.d.open = true; status.textContent = "Waiting for approval";
          return new Promise(res => {
            const row = h("div", "rs-chat-ask"), yes = h("button", "yes", "Approve"), no = h("button", "", "Reject");
            row.append(h("span", "", "Run this step?"), yes, no); b.d.appendChild(row); scroll();
            const fin = ok => { row.remove(); res(ok); };
            yes.onclick = () => fin(true); no.onclick = () => fin(false); ac.signal.addEventListener("abort", () => fin(false), {once: true});
          });
        };
        const onToken = s => { if (ac.signal.aborted) return; endThink(); if (!rec.text) { status.textContent = "Answering"; v.ans.classList.add("stream"); } rec.text += s; v.ans.textContent = rec.text; scroll(); };
        const goal = msg.goal ? {cycle: msg.goal.cycle, max: msg.goal.max, stop: () => stopGoal("Goal met")} : null;
        const history = conv.history.map(m => ({role: m.role === "user" ? "user" : "bot", text: m.text}));
        try {
          const r = await (agent.send || opt.send)(msg.full || msg.text, {history, signal: ac.signal, onToken, onThink, onStep, approve, attachments: msg.att, agent: aid, trust: st.trust, goal});
          if (typeof r === "string" && !rec.text) onToken(r);
          if (!ac.signal.aborted) ctx.sound("saved");
        } catch (e) {
          if (!ac.signal.aborted) { rec.err = true; rec.text = (rec.text ? rec.text + "\n" : "") + "Error: " + (e.message || e); v.ans.textContent = rec.text; v.ans.classList.add("err"); ctx.sound("error"); }
        }
        endThink(); done(); v.ans.classList.remove("stream");
        Object.values(v.steps).forEach(b => { if (b.data.status === "run" || b.data.status === "wait") { b.data.status = ac.signal.aborted ? "fail" : "ok"; b.st.textContent = b.data.status; b.st.className = "st " + b.data.status; } });
        if (ac.signal.aborted) { rec.text += rec.text ? " [stopped]" : "[stopped]"; v.ans.textContent = rec.text; }
        status.textContent = `${((Date.now() - t0) / 1000).toFixed(1)}s`;
        conv.history.push({role: "bot", agent: aid, text: rec.text, think: rec.think, thinkMs: rec.thinkMs, steps: rec.steps, err: rec.err || undefined});
        saveConv();
        if (st.busy[aid] === ac) delete st.busy[aid];
        const next = (st.queue[aid] || []).shift(); drawAgents(); updateGo();
        if (next) run(next);
      }
      function stop(aid) { const ac = st.busy[aid]; if (ac) ac.abort(); }

      /* ---- goal loop ---- */
      function goalCard() {
        const p = $(".rs-chat-pop");
        if (!p.hidden) { p.hidden = true; return; }
        p.innerHTML = `<h4>${I.goal}<span>Set a goal</span><button data-g="x" aria-label="Close">×</button></h4>
          <div class="rs-chat-warn">This goal loop sends the agent a message every cycle and can run without a limit.</div>
          <p>The shell nudges the selected agent with this goal at the interval below, until the agent says the goal is met or the cycle limit is reached.</p>
          <label for="g-desc">Goal description</label><textarea id="g-desc" data-g="desc"></textarea>
          <div class="row"><div><label>Seconds between nudges</label><input type="number" min="5" data-g="every" value="60"></div>
          <div><label>Max cycles (0 = ∞)</label><input type="number" min="0" data-g="max" value="0"></div></div>
          <div class="foot"><label><input type="checkbox" data-g="now" checked> Run first cycle now</label><button class="rs-chat-go" data-g="start" aria-label="Start goal">${I.send}</button></div>`;
        p.querySelector('[data-g="desc"]').value = (st.goal && st.goal.desc) || opt.goalTemplate || "";
        p.hidden = false; p.querySelector('[data-g="desc"]').focus();
      }
      $(".rs-chat-pop").addEventListener("click", e => {
        const g = e.target.closest("[data-g]"); if (!g) return; const p = $(".rs-chat-pop");
        if (g.dataset.g === "x") p.hidden = true;
        if (g.dataset.g === "start") {
          const desc = p.querySelector('[data-g="desc"]').value.trim(); if (!desc) { p.querySelector('[data-g="desc"]').focus(); return; }
          const every = Math.max(5, +p.querySelector('[data-g="every"]').value || 60), max = Math.max(0, +p.querySelector('[data-g="max"]').value || 0);
          stopGoal(); st.goal = {desc, every, max, cycle: 0, next: Date.now() + every * 1000};
          p.hidden = true;
          if (p.querySelector('[data-g="now"]').checked) cycle();
          st.goal.tick = setInterval(() => { if (!st.goal) return; if (Date.now() >= st.goal.next) cycle(); drawGoal(); }, 1000);
          drawGoal();
        }
      });
      $(".rs-chat-pop").addEventListener("keydown", e => { if (e.key === "Escape") $(".rs-chat-pop").hidden = true; });
      function cycle() {
        const g = st.goal; if (!g) return;
        if (g.max && g.cycle >= g.max) return stopGoal("Cycle limit reached");
        g.cycle++; g.next = Date.now() + g.every * 1000;
        submit(`[goal ${g.cycle}${g.max ? "/" + g.max : ""}] ${g.desc}`, {cycle: g.cycle, max: g.max});
        drawGoal();
      }
      function drawGoal() {
        const bar = $(".rs-chat-goalbar"), g = st.goal; bar.hidden = !g; $('[data-c="goal"]').classList.toggle("on", !!g); if (!g) return;
        bar.querySelector("span").textContent = `Goal · cycle ${g.cycle}${g.max ? "/" + g.max : "/∞"} · next in ${Math.max(0, Math.round((g.next - Date.now()) / 1000))}s · ${g.desc}`;
      }
      function stopGoal(why) {
        if (!st.goal) return; clearInterval(st.goal.tick); const g = st.goal; st.goal = null; drawGoal();
        if (why) { const n = h("div", "rs-chat-who", `Goal stopped after ${g.cycle} cycle${g.cycle === 1 ? "" : "s"}: ${why}`); log.appendChild(n); scroll(); }
      }

      /* ---- events ---- */
      const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 200) + "px"; };
      input.addEventListener("input", () => { grow(); updateGo(); });
      input.addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
        else if (e.key === "Escape") { if (!$(".rs-chat-pop").hidden) $(".rs-chat-pop").hidden = true; else stop(st.agent); }
      });
      el.addEventListener("click", e => {
        const ag = e.target.closest("[data-agent]"); if (ag) { st.agent = ag.dataset.agent; conv.agent = st.agent; store(); drawAgents(); updateGo(); input.focus(); return; }
        const c = e.target.closest("[data-c]"); if (!c) return;
        const k = c.dataset.c;
        if (k === "go") { if (go.classList.contains("stop")) stop(st.agent); else submit(); }
        else if (k === "attach") picker.click();
        else if (k === "goal") goalCard();
        else if (k === "goalstop") stopGoal("Stopped by you");
        else if (k === "trust") { const ks = Object.keys(TRUST); st.trust = ks[(ks.indexOf(st.trust) + 1) % ks.length]; conv.trust = st.trust; store(); drawTrust(); }
      });
      drawAgents(); drawTrust(); updateGo();
      st.stop = () => { Object.values(st.busy).forEach(a => a.abort()); stopGoal(); st.timers.forEach(t => clearInterval(t)); st.urls.forEach(u => URL.revokeObjectURL(u)); };
      return st;
    }

    if ((opt.place || "main") === "tab") {
      R.registerTabKind("chat", {
        icon: opt.icon || I.chat,
        menu: {label: title, group: opt.group || "a-work", order: 5},
        create(t, ctx) { t.label = title; t.title = title; t.chat = mountChat(t.el, ctx, newConv(), false); },
        show(t) { t.chat.input.focus(); },
        destroy(t) { t.chat.stop(); },
      });
      return;
    }

    const live = {};
    R.registerMain("chat", {
      create(el, ctx, id) {
        const c = getConv(id);
        if (!c) { const n = newConv(); queueMicrotask(() => ctx.go("rs:chat/" + n.id)); return; }
        live[id] = mountChat(el, ctx, c, true, () => ctx.refresh());
      },
      show(el, ctx, id) { if (live[id]) live[id].input.focus(); },
      destroy(el, ctx, id) { if (live[id]) { live[id].stop(); delete live[id]; } },
    });
    R.registerView("chat", {
      icon: opt.icon || I.chat, title: opt.listTitle || "Chats",
      render(el, ctx) {
        const cur = (/^rs:chat\/(.+)$/.exec(ctx.curHref || "") || [])[1];
        const rows = convs.filter(c => c.history.length || c.id === cur).sort((a, b) => b.updated - a.updated);
        el.innerHTML = `<div class="rs-h">${ctx.esc(opt.listTitle || "Chats")}</div>
          <div class="rs-it" data-chat="new"><div class="t" style="display:flex;align-items:center;gap:8px;color:var(--rs-accent)">${I.plus}<span>New chat</span></div></div>` +
          rows.map(c => `<div class="rs-it${c.id === cur ? " on" : ""}" data-chat="${ctx.esc(c.id)}"><div class="t">${ctx.esc(c.title)}<small>${c.history.length} messages</small></div></div>`).join("");
      },
      click(e, ctx) {
        const it = e.target.closest("[data-chat]"); if (!it) return;
        ctx.go("rs:chat/" + (it.dataset.chat === "new" ? newConv().id : it.dataset.chat));
      },
    });
  };
})(window.RailShell);
