/* railshell chat extension (opt-in). Load after src/railshell.js and BEFORE RailShell.mount():
 *
 *   RailShell.enableChat({
 *     place: "main",                         // "main" (default): top level, a Chats view in the rail + chat in ④
 *                                            // "tab": a Chat tab kind in the "+" menu of the right panel
 *     title: "Chat",
 *     placeholder: "Message… (/command · @file)",
 *     tips: ["Hide distractions with Focus mode (Ctrl+.)"],   // shown while waiting
 *     storageKey: "railshell-chat",          // conversations are kept in localStorage; false = memory only
 *     async send(text, {history, signal, onToken}) {          // your backend
 *       // stream: call onToken("piece") as pieces arrive; or just return the full reply
 *       // signal is aborted when the user presses Stop
 *       return "reply";
 *     },
 *   });
 *
 * With place "main", add "chat" to `views` in the mount config. Open a chat with
 * shell.go("rs:chat/new") or shell.go("rs:chat/<id>").
 * Messages are plain text (no HTML). Enter sends, Shift+Enter adds a line, Esc or the stop button cancels.
 */
(function (R) {
  "use strict";
  const icon = {
    chat: R.svg('<path d="M4 5h16v11H9l-5 4z"/>'),
    send: R.svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    plus: R.svg('<path d="M12 5v14M5 12h14"/>'),
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>',
  };
  let css = false;
  function addCss() {
    if (css) return; css = true;
    const s = document.createElement("style");
    s.textContent = `.rs-chat{display:flex;flex-direction:column;height:100%;background:var(--rs-bg)}
.rs-chat-log{flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.rs-chat.main .rs-chat-log,.rs-chat.main .rs-chat-think,.rs-chat.main .rs-chat-box{width:calc(100% - 32px);max-width:820px;margin-left:auto;margin-right:auto}
.rs-chat.main .rs-chat-log{padding:28px 24px}
.rs-chat-empty{margin:auto;color:var(--rs-muted);text-align:center}
.rs-chat-m{max-width:85%;white-space:pre-wrap;word-break:break-word;line-height:1.55;font-size:13px}
.rs-chat.main .rs-chat-m{font-size:14px}
.rs-chat-m.user{align-self:flex-end;background:var(--rs-accent-bg);color:var(--rs-fg);padding:8px 12px;border-radius:14px 14px 4px 14px}
.rs-chat-m.bot{align-self:flex-start;color:var(--rs-fg)}
.rs-chat-m.err{color:var(--rs-bad)}
.rs-chat-think{display:flex;align-items:center;gap:10px;padding:0 18px 8px;font-size:12px;color:var(--rs-muted);min-height:20px;box-sizing:border-box}
.rs-chat-think[hidden]{display:none}
.rs-chat-dots{display:inline-flex;gap:3px}.rs-chat-dots i{width:6px;height:6px;border-radius:50%;background:var(--rs-muted);animation:rs-chat-b 1s infinite ease-in-out}
.rs-chat-dots i:nth-child(2){animation-delay:.15s}.rs-chat-dots i:nth-child(3){animation-delay:.3s}
@keyframes rs-chat-b{0%,80%,100%{opacity:.3;transform:none}40%{opacity:1;transform:translateY(-3px)}}
@media (prefers-reduced-motion:reduce){.rs-chat-dots i{animation:none}}
.rs-chat-tip b{color:var(--rs-accent);font-weight:500;margin-right:4px}
.rs-chat-box{box-sizing:border-box;margin:0 12px 12px;border:1px solid var(--rs-line);border-radius:14px;background:var(--rs-card);padding:10px 12px 8px;transition:border-color 120ms}
.rs-chat.main .rs-chat-box{margin-bottom:20px;box-shadow:0 8px 24px rgb(0 0 0/.18)}
.rs-chat-box:focus-within{border-color:var(--rs-accent)}
.rs-chat-in{width:100%;border:0;outline:none;resize:none;background:transparent;color:var(--rs-fg);font-family:inherit;font-size:13px;line-height:1.5;max-height:180px}
.rs-chat.main .rs-chat-in{font-size:14px}
.rs-chat-in:focus,.rs-chat-in:focus-visible{outline:none;box-shadow:none}
.rs-chat-in::placeholder{color:var(--rs-muted)}
.rs-chat-bar{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:12px;color:var(--rs-muted)}
.rs-chat-bar span{flex:1}
.rs-chat-go{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--rs-accent);color:var(--rs-bg)}
.rs-chat-go:disabled{opacity:.4}.rs-chat-go.stop{background:var(--rs-bad)}
.rs-chat-new{display:flex;align-items:center;gap:8px;color:var(--rs-accent)}.rs-chat-new svg{width:16px;height:16px}`;
    document.head.appendChild(s);
  }

  R.enableChat = function (opt) {
    if (!opt || typeof opt.send !== "function") throw new Error("enableChat needs send()");
    addCss();
    const tips = opt.tips || [], title = opt.title || "Chat";
    const key = opt.storageKey === false ? null : opt.storageKey || "railshell-chat";

    /* conversations: [{id, title, updated, history: [{role, text}]}] */
    let convs = [];
    try { if (key) convs = JSON.parse(localStorage.getItem(key) || "[]"); } catch (_) { convs = []; }
    const store = () => { if (key) try { localStorage.setItem(key, JSON.stringify(convs.slice(-50))); } catch (_) {} };
    const newConv = () => { const c = {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: "New chat", updated: Date.now(), history: []}; convs.push(c); store(); return c; };
    const getConv = id => convs.find(c => c.id === id);

    /* one chat surface; used by both the main view and the tab */
    function mountChat(el, ctx, conv, main, onChange) {
      el.innerHTML = `<div class="rs-chat${main ? " main" : ""}"><div class="rs-chat-log" role="log" aria-live="polite"></div>
        <div class="rs-chat-think" hidden><span class="rs-chat-dots"><i></i><i></i><i></i></span><span>Thinking…</span><span class="rs-chat-tip"></span></div>
        <div class="rs-chat-box"><textarea class="rs-chat-in" rows="2" aria-label="Message"></textarea>
        <div class="rs-chat-bar"><span>${ctx.esc(opt.hint || "Enter to send · Shift+Enter new line")}</span><button class="rs-chat-go" aria-label="Send" disabled>${icon.send}</button></div></div></div>`;
      const $ = s => el.querySelector(s), log = $(".rs-chat-log"), input = $(".rs-chat-in"), go = $(".rs-chat-go"), think = $(".rs-chat-think");
      const st = {busy: null, tipTimer: 0, input};
      input.placeholder = opt.placeholder || "Message…";
      const add = (role, text) => { const e = log.querySelector(".rs-chat-empty"); if (e) e.remove();
        const m = document.createElement("div"); m.className = "rs-chat-m " + role; m.textContent = text; log.appendChild(m); log.scrollTop = log.scrollHeight; return m; };
      if (conv.history.length) conv.history.forEach(m => add(m.role, m.text));
      else { const e = document.createElement("div"); e.className = "rs-chat-empty"; e.textContent = opt.empty || "Ask anything."; log.appendChild(e); }
      const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; };
      const idle = () => { st.busy = null; think.hidden = true; go.classList.remove("stop"); go.innerHTML = icon.send; go.setAttribute("aria-label", "Send"); go.disabled = !input.value.trim(); clearInterval(st.tipTimer); };
      const saveConv = () => { conv.updated = Date.now(); store(); if (onChange) onChange(); };
      async function send() {
        const text = input.value.trim(); if (!text || st.busy) return;
        input.value = ""; grow(); add("user", text); conv.history.push({role: "user", text});
        if (conv.title === "New chat") conv.title = text.slice(0, 40);
        saveConv();
        const ac = new AbortController(); st.busy = ac;
        go.disabled = false; go.classList.add("stop"); go.innerHTML = icon.stop; go.setAttribute("aria-label", "Stop");
        think.hidden = false; let ti = 0;
        const showTip = () => { const tip = $(".rs-chat-tip"); tip.textContent = ""; if (!tips.length) return;
          const b = document.createElement("b"); b.textContent = "Tip:"; tip.append(b, tips[ti++ % tips.length]); };
        showTip(); st.tipTimer = setInterval(showTip, 6000);
        let bot = null, out = "";
        const onToken = s => { if (ac.signal.aborted) return; if (!bot) { bot = add("bot", ""); think.hidden = true; } out += s; bot.textContent = out; log.scrollTop = log.scrollHeight; };
        try {
          const r = await opt.send(text, {history: conv.history.slice(), signal: ac.signal, onToken});
          if (typeof r === "string" && !out) onToken(r);
          if (!ac.signal.aborted) { conv.history.push({role: "bot", text: out}); ctx.sound("saved"); }
        } catch (err) {
          if (!ac.signal.aborted) { const msg = "Error: " + (err.message || err); add("bot err", msg); conv.history.push({role: "bot err", text: msg}); ctx.sound("error"); }
        }
        if (ac.signal.aborted && out) conv.history.push({role: "bot", text: out + " [stopped]"});
        saveConv(); if (st.busy === ac) idle();
      }
      input.addEventListener("input", () => { grow(); if (!st.busy) go.disabled = !input.value.trim(); });
      input.addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
        else if (e.key === "Escape" && st.busy) { st.busy.abort(); idle(); }
      });
      go.addEventListener("click", () => { if (st.busy) { st.busy.abort(); idle(); } else send(); });
      st.stop = () => { if (st.busy) st.busy.abort(); clearInterval(st.tipTimer); };
      return st;
    }

    if ((opt.place || "main") === "tab") {
      R.registerTabKind("chat", {
        icon: opt.icon || icon.chat,
        menu: {label: title, group: opt.group || "a-work", order: 5},
        create(t, ctx) { t.label = title; t.title = title; t.chat = mountChat(t.el, ctx, newConv(), false); },
        show(t) { t.chat.input.focus(); },
        destroy(t) { t.chat.stop(); },
      });
      return;
    }

    /* top level: rail view "chat" lists conversations; ④ shows the open one */
    const live = {};
    R.registerMain("chat", {
      create(el, ctx, id) {
        let c = getConv(id);
        if (!c) { c = newConv(); queueMicrotask(() => ctx.go("rs:chat/" + c.id)); return; }   // "rs:chat/new" or unknown id
        live[id] = mountChat(el, ctx, c, true, () => ctx.refresh());
      },
      show(el, ctx, id) { if (live[id]) live[id].input.focus(); },
      destroy(el, ctx, id) { if (live[id]) { live[id].stop(); delete live[id]; } },
    });
    R.registerView("chat", {
      icon: opt.icon || icon.chat, title: opt.listTitle || "Chats",
      render(el, ctx) {
        const cur = (/^rs:chat\/(.+)$/.exec(ctx.curHref || "") || [])[1];
        const rows = convs.filter(c => c.history.length || c.id === cur).sort((a, b) => b.updated - a.updated);
        el.innerHTML = `<div class="rs-h">${ctx.esc(opt.listTitle || "Chats")}</div>
          <div class="rs-it" data-chat="new"><div class="t rs-chat-new">${icon.plus}<span>New chat</span></div></div>` +
          rows.map(c => `<div class="rs-it${c.id === cur ? " on" : ""}" data-chat="${ctx.esc(c.id)}"><div class="t">${ctx.esc(c.title)}<small>${c.history.length} messages</small></div></div>`).join("");
      },
      click(e, ctx) {
        const it = e.target.closest("[data-chat]"); if (!it) return;
        if (it.dataset.chat === "new") ctx.go("rs:chat/" + newConv().id); else ctx.go("rs:chat/" + it.dataset.chat);
      },
    });
  };
})(window.RailShell);
