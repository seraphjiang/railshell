/* railshell chat extension (opt-in). Load after src/railshell.js, then call:
 *
 *   RailShell.enableChat({
 *     title: "Chat",                         // tab label and "+" menu entry
 *     placeholder: "Message… (/command · @file)",
 *     tips: ["Hide distractions with Focus mode (Ctrl+.)"],   // shown while waiting
 *     async send(text, {history, signal, onToken}) {          // your backend
 *       // stream: call onToken("piece") as pieces arrive; or just return the full reply
 *       // signal is aborted when the user presses Stop
 *       return "reply";
 *     },
 *   });
 *
 * It adds a "chat" tab kind (in the "+" menu). Messages are plain text (no HTML).
 * Enter sends, Shift+Enter adds a line, Esc or the stop button cancels.
 */
(function (R) {
  "use strict";
  const icon = {
    chat: R.svg('<path d="M4 5h16v11H9l-5 4z"/>'),
    send: R.svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>',
  };
  let css = false;
  function addCss() {
    if (css) return; css = true;
    const s = document.createElement("style");
    s.textContent = `.rs-chat{display:flex;flex-direction:column;height:100%;background:var(--rs-bg)}
.rs-chat-log{flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.rs-chat-empty{margin:auto;color:var(--rs-muted);text-align:center}
.rs-chat-m{max-width:85%;white-space:pre-wrap;word-break:break-word;line-height:1.55;font-size:13px}
.rs-chat-m.user{align-self:flex-end;background:var(--rs-accent-bg);color:var(--rs-fg);padding:8px 12px;border-radius:14px 14px 4px 14px}
.rs-chat-m.bot{align-self:flex-start;color:var(--rs-fg)}
.rs-chat-m.err{color:var(--rs-bad)}
.rs-chat-think{display:flex;align-items:center;gap:10px;padding:0 18px 8px;font-size:12px;color:var(--rs-muted);min-height:20px}
.rs-chat-think[hidden]{display:none}
.rs-chat-dots{display:inline-flex;gap:3px}.rs-chat-dots i{width:6px;height:6px;border-radius:50%;background:var(--rs-muted);animation:rs-chat-b 1s infinite ease-in-out}
.rs-chat-dots i:nth-child(2){animation-delay:.15s}.rs-chat-dots i:nth-child(3){animation-delay:.3s}
@keyframes rs-chat-b{0%,80%,100%{opacity:.3;transform:none}40%{opacity:1;transform:translateY(-3px)}}
@media (prefers-reduced-motion:reduce){.rs-chat-dots i{animation:none}}
.rs-chat-tip b{color:var(--rs-accent);font-weight:500;margin-right:4px}
.rs-chat-box{margin:0 12px 12px;border:1px solid var(--rs-line);border-radius:14px;background:var(--rs-card);padding:10px 12px 8px;transition:border-color 120ms}
.rs-chat-box:focus-within{border-color:var(--rs-accent)}
.rs-chat-in{width:100%;border:0;outline:none;resize:none;background:transparent;color:var(--rs-fg);font-family:inherit;font-size:13px;line-height:1.5;max-height:180px}
.rs-chat-in:focus,.rs-chat-in:focus-visible{outline:none;box-shadow:none}
.rs-chat-in::placeholder{color:var(--rs-muted)}
.rs-chat-bar{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:12px;color:var(--rs-muted)}
.rs-chat-bar span{flex:1}
.rs-chat-go{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--rs-accent);color:var(--rs-bg)}
.rs-chat-go:disabled{opacity:.4}.rs-chat-go.stop{background:var(--rs-bad)}`;
    document.head.appendChild(s);
  }

  R.enableChat = function (opt) {
    if (!opt || typeof opt.send !== "function") throw new Error("enableChat needs send()");
    addCss();
    const tips = opt.tips || [];
    R.registerTabKind("chat", {
      icon: opt.icon || icon.chat,
      menu: {label: opt.title || "Chat", group: opt.group || "a-work", order: 5},
      create(t, ctx) {
        t.label = opt.title || "Chat"; t.title = t.label; t.history = [];
        t.el.innerHTML = `<div class="rs-chat"><div class="rs-chat-log" role="log" aria-live="polite"><div class="rs-chat-empty">${ctx.esc(opt.empty || "Ask anything.")}</div></div>
          <div class="rs-chat-think" hidden><span class="rs-chat-dots"><i></i><i></i><i></i></span><span>Thinking…</span><span class="rs-chat-tip"></span></div>
          <div class="rs-chat-box"><textarea class="rs-chat-in" rows="2" aria-label="Message"></textarea>
          <div class="rs-chat-bar"><span>${ctx.esc(opt.hint || "Enter to send · Shift+Enter new line")}</span><button class="rs-chat-go" aria-label="Send" disabled>${icon.send}</button></div></div></div>`;
        const $ = s => t.el.querySelector(s), log = $(".rs-chat-log"), input = $(".rs-chat-in"), go = $(".rs-chat-go"), think = $(".rs-chat-think");
        input.placeholder = opt.placeholder || "Message…";
        const add = (role, text) => { const e = log.querySelector(".rs-chat-empty"); if (e) e.remove();
          const m = document.createElement("div"); m.className = "rs-chat-m " + role; m.textContent = text; log.appendChild(m); log.scrollTop = log.scrollHeight; return m; };
        const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; };
        const idle = () => { t.busy = null; think.hidden = true; go.classList.remove("stop"); go.innerHTML = icon.send; go.setAttribute("aria-label", "Send"); go.disabled = !input.value.trim(); clearInterval(t.tipTimer); };
        async function send() {
          const text = input.value.trim(); if (!text || t.busy) return;
          input.value = ""; grow(); add("user", text); t.history.push({role: "user", text});
          const ac = new AbortController(); t.busy = ac;
          go.disabled = false; go.classList.add("stop"); go.innerHTML = icon.stop; go.setAttribute("aria-label", "Stop");
          think.hidden = false; let ti = 0;
          const showTip = () => { const tip = $(".rs-chat-tip"); tip.textContent = ""; if (!tips.length) return;
            const b = document.createElement("b"); b.textContent = "Tip:"; tip.append(b, tips[ti++ % tips.length]); };
          showTip(); t.tipTimer = setInterval(showTip, 6000);
          let bot = null, out = "";
          const onToken = s => { if (ac.signal.aborted) return; if (!bot) { bot = add("bot", ""); think.hidden = true; } out += s; bot.textContent = out; log.scrollTop = log.scrollHeight; };
          try {
            const r = await opt.send(text, {history: t.history.slice(), signal: ac.signal, onToken});
            if (typeof r === "string" && !out) onToken(r);
            if (!ac.signal.aborted) { t.history.push({role: "bot", text: out}); ctx.sound("saved"); }
          } catch (err) {
            if (!ac.signal.aborted) { add("bot err", "Error: " + (err.message || err)); ctx.sound("error"); }
          }
          if (ac.signal.aborted && out) t.history.push({role: "bot", text: out + " [stopped]"});
          idle();
        }
        input.addEventListener("input", () => { grow(); if (!t.busy) go.disabled = !input.value.trim(); });
        input.addEventListener("keydown", e => {
          if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
          else if (e.key === "Escape" && t.busy) t.busy.abort();
        });
        go.addEventListener("click", () => { if (t.busy) { t.busy.abort(); idle(); } else send(); });
        t.input = input;
      },
      show(t) { t.input.focus(); },
      destroy(t) { if (t.busy) t.busy.abort(); clearInterval(t.tipTimer); },
    });
  };
})(window.RailShell);
