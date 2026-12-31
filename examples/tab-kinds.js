/* Example tab kinds for railshell. Load after src/railshell.js.
 *
 * Each kind with a `menu` shows up in the "+" menu of the right panel.
 *   menu: {label, group, order, icon?, enabled?: ctx => bool, opts?: ctx => options | Promise | null}
 * `opts` returns the options passed to create(); return null to cancel.
 * Copy one of these as a starting point. All user text goes through textContent or ctx.esc.
 */
(function (R) {
  "use strict";
  const icon = {
    notes: R.svg('<path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h4"/>'),
    web:   R.svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    logs:  R.svg('<path d="M6 4h12v16H6z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    clock: R.svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  };

  /* 1. Notes: a scratch pad kept in localStorage. Shows dirty-free autosave. */
  R.registerTabKind("notes", {
    icon: icon.notes, key: () => "notes", restore: () => ({}),
    menu: {label: "Notes", group: "a-work", order: 10},
    create(t) {
      t.label = "Notes"; t.title = "Scratch notes (saved in this browser)";
      const ta = document.createElement("textarea");
      ta.className = "rs-ex-notes"; ta.placeholder = "Type here. Saved as you type.";
      ta.value = localStorage.getItem("railshell-notes") || "";
      ta.addEventListener("input", () => localStorage.setItem("railshell-notes", ta.value));
      t.el.appendChild(ta); t.ta = ta;
    },
    show(t) { t.ta.focus(); },
  });

  /* 2. Web preview: any http(s) URL in a sandboxed iframe. Asks for the URL. */
  R.registerTabKind("web", {
    icon: icon.web, key: o => o.url, restore: t => ({url: t.url}),
    menu: {label: "Preview", group: "b-tools", order: 20, opts: () => {
      const u = prompt("URL to preview", "https://example.com/"); if (!u) return null;
      if (!/^https?:\/\//i.test(u)) throw new Error("Only http(s) URLs");
      return {url: u};
    }},
    create(t) {
      t.label = new URL(t.url).host; t.title = t.url;
      const f = document.createElement("iframe");
      f.className = "rs-ex-web"; f.src = t.url; f.title = t.url;
      f.setAttribute("sandbox", "allow-scripts allow-forms allow-popups");   // no same-origin: cannot touch the shell
      f.referrerPolicy = "no-referrer";
      t.el.appendChild(f);
    },
  });

  /* 3. Logs: a live stream. Replace the timer with an EventSource or WebSocket. Cleans up in destroy(). */
  R.registerTabKind("logs", {
    icon: icon.logs, key: o => o.service,
    menu: {label: "Logs", group: "c-ops", order: 10, opts: c => ({service: (c.cfg.hosts.find(h => h.state === "running") || {id: "app"}).id})},
    create(t) {
      t.label = "logs · " + t.service; t.title = "Live logs for " + t.service;
      const pre = document.createElement("pre"); pre.className = "rs-ex-logs"; t.el.appendChild(pre);
      const lv = ["INFO", "INFO", "INFO", "WARN", "ERROR"];
      t.timer = setInterval(() => {
        const line = `${new Date().toISOString().slice(11, 19)} ${lv[Math.floor(Math.random() * lv.length)]} ${t.service}: request ${Math.floor(Math.random() * 9000 + 1000)} done\n`;
        const stick = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 4;
        pre.append(line); if (pre.childNodes.length > 500) pre.firstChild.remove();
        if (stick) pre.scrollTop = pre.scrollHeight;
      }, 700);
    },
    destroy(t) { clearInterval(t.timer); },
  });

  /* 4. Timer: smallest possible kind. Many can be open (no key). */
  R.registerTabKind("timer", {
    icon: icon.clock,
    menu: {label: "Timer", group: "c-ops", order: 20},
    create(t) {
      t.label = "timer"; const start = Date.now();
      const d = document.createElement("div"); d.className = "rs-ex-timer"; t.el.appendChild(d);
      const tick = () => { const s = Math.floor((Date.now() - start) / 1000); d.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
      tick(); t.timer = setInterval(tick, 1000);
    },
    destroy(t) { clearInterval(t.timer); },
  });

  /* tiny styles, tokens only */
  const css = document.createElement("style");
  css.textContent = `.rs-ex-notes{width:100%;height:100%;border:0;resize:none;padding:14px;background:var(--rs-bg);color:var(--rs-fg);font:13px/1.6 ui-monospace,Menlo,monospace;outline:none}
.rs-ex-web{width:100%;height:100%;border:0;background:var(--rs-card)}
.rs-ex-logs{margin:0;height:100%;overflow:auto;padding:10px 12px;background:var(--rs-term);color:var(--rs-fg);font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap}
.rs-ex-timer{height:100%;display:grid;place-items:center;font:600 48px ui-monospace,Menlo,monospace;color:var(--rs-fg)}`;
  document.head.appendChild(css);
})(window.RailShell);
