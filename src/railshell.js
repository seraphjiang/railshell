/*! railshell v0.1.0 — five-zone app shell (top bar, rail, list, main, tabbed right panel). MIT.
 *
 *   const shell = RailShell.mount(document.getElementById("app"), config);
 *
 * No dependencies. Optional: xterm.js (window.Terminal + window.FitAddon) for
 * terminal tabs, and an editor bundle exposing window.RSEditor (see
 * adapters/editor-entry.js) for file tabs; without it file tabs use a textarea.
 * See SPEC.md for the design contract and PROTOCOL.md for the server side.
 */
(function (global) {
  "use strict";
  /* sounds: short Web Audio tones, no files. Each note is {freq Hz, start s, dur s, gain 0..1}. */
  const SOUNDS = {
    chime: [{freq: 1047, start: 0, dur: 0.30, gain: 1}, {freq: 1319, start: 0.15, dur: 0.35, gain: 1}, {freq: 1568, start: 0.30, dur: 0.40, gain: 0.85}],
    ding:  [{freq: 1760, start: 0, dur: 0.45, gain: 1}],
    blip:  [{freq: 880, start: 0, dur: 0.08, gain: 1}],
    pop:   [{freq: 220, start: 0, dur: 0.12, gain: 0.9}],
    pulse: [{freq: 660, start: 0, dur: 0.12, gain: 1}, {freq: 880, start: 0.15, dur: 0.12, gain: 1}, {freq: 660, start: 0.30, dur: 0.12, gain: 0.9}, {freq: 880, start: 0.45, dur: 0.12, gain: 0.9}],
  };
  let audio;
  function playSound(name = "chime", volume = 0.5) {
    const notes = SOUNDS[name]; const AC = global.AudioContext || global.webkitAudioContext;
    if (!notes || !AC) return;
    try {
      audio = audio || new AC();
      if (audio.state === "suspended") audio.resume();
      const now = audio.currentTime;
      for (const n of notes) {
        const osc = audio.createOscillator(), amp = audio.createGain();
        osc.type = "sine"; osc.frequency.value = n.freq;
        const t0 = now + n.start, t1 = t0 + n.dur, peak = Math.max(0.0002, n.gain * volume);
        amp.gain.setValueAtTime(0, t0); amp.gain.linearRampToValueAtTime(peak, t0 + 0.005); amp.gain.exponentialRampToValueAtTime(0.0001, t1);
        osc.connect(amp).connect(audio.destination); osc.start(t0); osc.stop(t1 + 0.02);
      }
    } catch (_) { /* audio is optional */ }
  }

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const enc = new TextEncoder(), dec = new TextDecoder();
  const size = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const svg = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    apps: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    term: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>'),
    files: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
    media: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/>'),
    list: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    panel: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>'),
    folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    more: svg('<circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>'),
    dockL: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16"/>'),
    dockR: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>'),
    dockB: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>'),
    bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    check: svg('<path d="M4 12l5 5L20 6"/>'),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    up: svg('<circle cx="12" cy="12" r="9"/><path d="M12 16V8M8 12l4-4 4 4"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    pulse: svg('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
    agent: svg('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>'),
    focus: svg('<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/><rect x="9" y="9" width="6" height="6" rx="1"/>'),
  };
  const tabKinds = {};
  const viewKinds = {};
  const mainKinds = {};

  /* ------------------------------------------------------------ adapters */
  // Default HTTP adapters follow PROTOCOL.md. Pass your own in config to mock or re-route.
  const httpFiles = (base, headers) => {
    const get = (host, op, path) => fetch(`${base}/${encodeURIComponent(host)}/${op}?path=${encodeURIComponent(path)}`, {credentials: "same-origin"})
      .then(async r => { const j = await r.json().catch(() => ({error: "HTTP " + r.status})); if (!r.ok) throw Object.assign(new Error(j.error || r.status), {status: r.status}); return j; });
    return {
      list: (host, path) => get(host, "list", path),
      read: (host, path) => get(host, "read", path),
      rawUrl: (host, path) => `${base}/${encodeURIComponent(host)}/raw?path=${encodeURIComponent(path)}`,
      write: async (host, path, text, baseSha) => {
        const r = await fetch(`${base}/${encodeURIComponent(host)}/write`, {method: "POST", credentials: "same-origin",
          headers: {"Content-Type": "application/json", ...headers}, body: JSON.stringify({path, text, base_sha: baseSha})});
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(j.error || r.status), {status: r.status});
        return j;
      },
    };
  };
  // ttyd WebSocket protocol: '0'+data input/output, '1'+JSON resize / title.
  const ttydTerminal = urlFor => ({
    connect(hostId, term, on) {
      const ws = new WebSocket(urlFor(hostId), ["tty"]);
      ws.binaryType = "arraybuffer";
      const send = s => { if (ws.readyState === 1) ws.send(enc.encode(s)); };
      ws.onopen = () => { on.open(); ws.send(enc.encode(JSON.stringify({AuthToken: "", columns: term.cols, rows: term.rows}))); };
      ws.onmessage = e => {
        const d = typeof e.data === "string" ? enc.encode(e.data) : new Uint8Array(e.data);
        if (d[0] === 48) term.write(d.subarray(1)); else if (d[0] === 49) on.title(dec.decode(d.subarray(1)));
      };
      ws.onclose = () => on.close();
      return {input: s => send("0" + s), resize: (cols, rows) => send("1" + JSON.stringify({columns: cols, rows})), close: () => ws.close()};
    },
  });

  /* ------------------------------------------------------------ mount */
  function mount(root, cfg) {
    cfg = Object.assign({
      brand: "app", user: "", storageKey: "railshell", apps: [], hosts: [], views: ["apps", "terminals", "files"],
      home: null, status: [], writeHeaders: {"X-Shell": "1"}, phoneWidth: 760,
      sound: true, soundVolume: 0.3, widgets: [], dock: "right",
      sounds: {tabOpen: "blip", tabClose: "pop", saved: "chime", error: "pulse", bell: "ding", disconnect: "pop", notify: "ding"},
      notifications: {max: 200, persist: true},
    }, cfg);
    const files = cfg.files === undefined ? httpFiles(cfg.filesBase || "/api/fs", cfg.writeHeaders) : cfg.files;
    const terminal = cfg.terminal === undefined ? ttydTerminal(id => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/term/${encodeURIComponent(id)}`) : cfg.terminal;
    const S = (() => { try { return JSON.parse(localStorage.getItem(cfg.storageKey) || "{}"); } catch (_) { return {}; } })();
    const save = () => { try { localStorage.setItem(cfg.storageKey, JSON.stringify(S)); } catch (_) {} };
    const phone = () => matchMedia(`(max-width:${cfg.phoneWidth}px)`).matches;

    root.classList.add("rs");
    root.innerHTML = `
<div class="rs-top">
  <button class="rs-ib" data-rs="tList" title="List (Ctrl+B)" aria-label="Toggle list" aria-pressed="true">${ICON.list}</button>
  <span class="rs-brand">${esc(cfg.brand)}</span>
  <div class="rs-widgets" data-rs="widgets"></div>
  <div class="rs-cmdwrap"><input class="rs-cmd" data-rs="cmd" placeholder="Run a command  (Ctrl+K)" autocomplete="off" aria-label="Run a command"><div class="rs-hits" data-rs="hits" hidden role="listbox"></div></div>
  <button class="rs-ib" data-rs="tFocus" title="Focus: hide list and panel (Ctrl+.)" aria-label="Focus mode">${ICON.focus}</button>
  <span data-rs="status"></span><span class="rs-user">${esc(cfg.user)}</span>
  <div class="rs-nwrap"><button class="rs-ib rs-bell" data-rs="bell" title="Notifications" aria-label="Notifications" aria-haspopup="dialog" aria-expanded="false">${ICON.bell}<span class="rs-count" data-rs="badge" hidden></span></button>
    <div class="rs-ncard" data-rs="ncard" role="dialog" aria-label="Notifications" hidden>
      <div class="rs-nhead"><b>Notifications</b><button class="rs-ib" data-nact="read" title="Mark all read" aria-label="Mark all read">${ICON.check}</button><button class="rs-ib" data-nact="clear" title="Clear all" aria-label="Clear all">${ICON.trash}</button></div>
      <input class="rs-nsearch" data-rs="nsearch" placeholder="Search…" autocomplete="off" aria-label="Search notifications">
      <div class="rs-nlist" data-rs="nlist"></div>
    </div></div>
  <button class="rs-ib" data-rs="tRight" title="Right panel (Ctrl+J)" aria-label="Toggle right panel" aria-pressed="true">${ICON.panel}</button>
</div>
<div class="rs-frame" data-rs="frame">
  <nav class="rs-rail" data-rs="rail" aria-label="Views"></nav>
  <aside class="rs-list"><div class="rs-list-in" data-rs="list"></div><div class="rs-lsplit" data-rs="lsplit" tabindex="0" title="Drag to resize (← → Shift Home End; Enter resets)" role="separator" aria-orientation="vertical" aria-label="Resize list" aria-valuemin="180" aria-valuemax="480"></div></aside>
  <section class="rs-main"><iframe class="rs-page" data-rs="page" title="page"></iframe><div class="rs-marks" data-rs="marks" hidden></div><div class="rs-tip" data-rs="tip"></div></section>
  <div class="rs-split" data-rs="split" tabindex="0" title="Drag to resize (← → Shift Home End; Enter resets)" role="separator" aria-orientation="vertical" aria-label="Resize panel"></div>
  <aside class="rs-right" aria-label="Tabs"><div class="rs-tabs" data-rs="tabs" role="tablist"></div><div class="rs-panes" data-rs="panes"><div class="rs-empty" data-rs="empty">No open tabs.</div></div><div class="rs-newmenu" data-rs="newmenu" role="menu" hidden></div><button class="rs-ib rs-more" data-rs="more" title="Panel options" aria-label="Panel options" aria-haspopup="menu">${ICON.more}</button><div class="rs-newmenu" data-rs="moremenu" role="menu" hidden></div></aside>
</div>`;
    const $ = k => root.querySelector(`[data-rs="${k}"]`);
    const frame = $("frame");
    const ctx = {cfg, S, save, esc, size, files, terminal, phone, root, $};
    /* ctx.sound("saved") plays the sound mapped to that event (or a raw sound name); muted by cfg.sound=false or the Ctrl+K toggle */
    let booted = false;
    ctx.sound = ev => { if (!booted || cfg.sound === false || S.mute) return; playSound((cfg.sounds || {})[ev] || ev, cfg.soundVolume); };
    ctx.setMute = m => { S.mute = !!m; save(); };

    /* smooth hide: grid tracks animate; content fades */
    function setList(on) { frame.classList.toggle("nolist", !on); $("tList").setAttribute("aria-pressed", on); S.list = on; save(); markFocus(); }
    function setRight(on) { frame.classList.toggle("noright", !on); $("tRight").setAttribute("aria-pressed", on); S.right = on; save(); markFocus(); setTimeout(fitCur, 280); }
    const markFocus = () => { const f = frame.classList.contains("nolist") && frame.classList.contains("noright"); $("tFocus").setAttribute("aria-pressed", f); $("tFocus").title = f ? "Exit focus (Ctrl+.)" : "Focus: hide list and panel (Ctrl+.)"; };
    ctx.setList = setList; ctx.setRight = setRight;
    if (S.w) frame.style.setProperty("--rs-right-w", S.w);
    if (S.h) frame.style.setProperty("--rs-bottom-h", S.h);
    if (S.lw) frame.style.setProperty("--rs-list-w", S.lw);
    setList(phone() ? false : S.list !== false); setRight(phone() ? false : S.right !== false);
    $("tList").onclick = () => setList(frame.classList.contains("nolist"));
    $("tRight").onclick = () => setRight(frame.classList.contains("noright"));
    frame.addEventListener("transitionend", e => { if (/^grid-template-(columns|rows)$/.test(e.propertyName)) fitCur(); });
    /* dock: the tab panel sits right (default), left or bottom */
    const DOCKS = ["right", "left", "bottom"];
    ctx.dock = () => frame.dataset.dock;
    ctx.setDock = d => {
      if (!DOCKS.includes(d)) d = "right";
      frame.dataset.dock = d; S.dock = d; save();
      $("split").setAttribute("aria-orientation", d === "bottom" ? "horizontal" : "vertical");
      setTimeout(fitCur, 280);
    };
    ctx.setDock(S.dock || cfg.dock);
    $("split").addEventListener("pointerdown", e => {
      e.preventDefault(); frame.classList.add("dragging"); $("page").style.pointerEvents = "none";
      const d = ctx.dock(), fr = frame.getBoundingClientRect(), pr = $("split").nextElementSibling.getBoundingClientRect();
      const move = ev => {
        if (d === "bottom") frame.style.setProperty("--rs-bottom-h", Math.round(Math.min(Math.max(fr.bottom - ev.clientY, 120), fr.height * .8)) + "px");
        else frame.style.setProperty("--rs-right-w", Math.round(Math.min(Math.max(d === "left" ? ev.clientX - pr.left : fr.right - ev.clientX, 260), innerWidth * .75)) + "px");
        fitCur();
      };
      const up = () => { frame.classList.remove("dragging"); $("page").style.pointerEvents = "";
        if (d === "bottom") S.h = frame.style.getPropertyValue("--rs-bottom-h"); else S.w = frame.style.getPropertyValue("--rs-right-w"); save();
        removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    });
    /* list width: drag its right edge (180..480px); double-click resets */
    $("lsplit").addEventListener("pointerdown", e => {
      e.preventDefault(); frame.classList.add("dragging"); $("page").style.pointerEvents = "none";
      const left = $("lsplit").parentElement.getBoundingClientRect().left;
      const move = ev => { frame.style.setProperty("--rs-list-w", Math.round(Math.min(Math.max(ev.clientX - left, 180), 480)) + "px"); fitCur(); };
      const up = () => {
        frame.classList.remove("dragging"); $("page").style.pointerEvents = "";
        S.lw = frame.style.getPropertyValue("--rs-list-w");
        $("lsplit").setAttribute("aria-valuenow", parseInt(S.lw, 10));
        save(); removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    });
    $("lsplit").addEventListener("dblclick", () => {
      frame.style.removeProperty("--rs-list-w"); delete S.lw; save();
      $("lsplit").removeAttribute("aria-valuenow");
    });
    /* list splitter keyboard: ← → (Shift = ×5), Home/End = min/max, Enter = reset */
    (function() {
      const L = $("lsplit"), LW_MIN = 180, LW_MAX = 480, LW_DEF = 232, STEP = 10, BIG = 50;
      const getW = () => parseInt(frame.style.getPropertyValue("--rs-list-w") || LW_DEF, 10);
      const setLW = w => {
        w = Math.round(Math.min(Math.max(w, LW_MIN), LW_MAX));
        frame.style.setProperty("--rs-list-w", w + "px");
        L.setAttribute("aria-valuenow", w);
        S.lw = w + "px"; save(); fitCur();
      };
      if (S.lw) L.setAttribute("aria-valuenow", getW());
      L.addEventListener("keydown", e => {
        const step = e.shiftKey ? BIG : STEP;
        if      (e.key === "ArrowLeft")  { e.preventDefault(); setLW(getW() - step); }
        else if (e.key === "ArrowRight") { e.preventDefault(); setLW(getW() + step); }
        else if (e.key === "Home")       { e.preventDefault(); setLW(LW_MIN); }
        else if (e.key === "End")        { e.preventDefault(); setLW(LW_MAX); }
        else if (e.key === "Enter")      { e.preventDefault(); frame.style.removeProperty("--rs-list-w"); delete S.lw; save(); L.removeAttribute("aria-valuenow"); fitCur(); }
      });
    })();
    /* right-panel splitter keyboard: ← → Up/Down (Shift = ×5), Home/End, Enter = reset */
    (function() {
      const SP = $("split"), STEP = 20, BIG = 100;
      SP.addEventListener("keydown", e => {
        const d = ctx.dock(), fr = frame.getBoundingClientRect(), isH = d === "bottom";
        const shrink = isH ? e.key === "ArrowUp" : e.key === "ArrowLeft";
        const grow   = isH ? e.key === "ArrowDown" : e.key === "ArrowRight";
        if (!shrink && !grow && e.key !== "Home" && e.key !== "End" && e.key !== "Enter") return;
        e.preventDefault();
        const step = e.shiftKey ? BIG : STEP;
        if (isH) {
          const cur = parseInt(frame.style.getPropertyValue("--rs-bottom-h") || Math.round(fr.height * .38), 10);
          const nw = e.key === "Home" ? 120 : e.key === "End" ? Math.round(fr.height * .8) : e.key === "Enter" ? Math.round(fr.height * .38) : cur + (shrink ? -step : step);
          frame.style.setProperty("--rs-bottom-h", Math.round(Math.min(Math.max(nw, 120), fr.height * .8)) + "px");
          S.h = frame.style.getPropertyValue("--rs-bottom-h");
        } else {
          const cur = parseInt(frame.style.getPropertyValue("--rs-right-w") || Math.round(innerWidth * .46), 10);
          const nw = e.key === "Home" ? 260 : e.key === "End" ? Math.round(innerWidth * .75) : e.key === "Enter" ? Math.round(innerWidth * .46) : cur + (shrink ? -step : step);
          frame.style.setProperty("--rs-right-w", Math.round(Math.min(Math.max(nw, 260), innerWidth * .75)) + "px");
          S.w = frame.style.getPropertyValue("--rs-right-w");
        }
        save(); fitCur();
      });
    })();

    /* status pills */
    ctx.setStatus = pills => { $("status").innerHTML = (pills || []).map(p => `<span class="rs-pill" title="${esc(p.title || "")}">${esc(p.text)}</span>`).join(" "); };
    ctx.setStatus(cfg.status);

    /* top-bar widgets: a small pill, click for a detail card. Data only; the shell draws and escapes it.
       {id, icon?, every?: ms, load: async () => data, pill: data => [{label?, value, level?}], detail: data => {title, rows: [{label, value, pct?, level?}], foot?}} */
    const wstate = {};
    const lvl = l => l === "bad" || l === "warn" || l === "ok" ? ` ${l}` : "";
    function drawWidget(w) {
      const st = wstate[w.id], el = $("widgets").querySelector(`[data-w="${CSS.escape(w.id)}"]`); if (!el) return;
      let pill = [], det = null;
      try { pill = st.err ? [{value: "—", level: "bad"}] : st.data === undefined ? [{value: "…"}] : w.pill(st.data) || []; } catch (_) { pill = [{value: "!", level: "bad"}]; }
      el.querySelector(".rs-wpill").innerHTML = (w.icon ? `<span class="rs-wic">${w.icon}</span>` : "") +
        pill.map(p => `<span class="rs-wv${lvl(p.level)}">${p.label ? `<i>${esc(p.label)}</i>` : ""}${esc(p.value)}</span>`).join("");
      if (!st.open) return;
      try { det = st.err ? {title: w.title || w.id, rows: [], foot: "Error: " + st.err} : st.data === undefined ? {title: w.title || w.id, rows: [], foot: "Loading…"} : w.detail ? w.detail(st.data) : null; } catch (e) { det = {title: w.id, rows: [], foot: String(e.message || e)}; }
      el.querySelector(".rs-wcard").innerHTML = !det ? "" : `<div class="rs-wh">${esc(det.title || w.title || w.id)}</div>` +
        (det.rows || []).map(r => `<div class="rs-wr"><span>${esc(r.label)}</span><span class="rs-wv${lvl(r.level)}">${esc(r.value)}</span>` +
          (typeof r.pct === "number" ? `<div class="rs-wbar"><b class="${lvl(r.level).trim()}" style="width:${Math.max(0, Math.min(100, r.pct)).toFixed(0)}%"></b></div>` : "") + `</div>`).join("") +
        (det.foot ? `<div class="rs-wfoot">${esc(det.foot)}</div>` : "");
    }
    async function pollWidget(w) {
      const st = wstate[w.id];
      try { st.data = await w.load(ctx); st.err = null; } catch (e) { st.err = String(e.message || e); }
      drawWidget(w); st.timer = setTimeout(() => pollWidget(w), w.every || 5000);
    }
    ctx.setWidgets = list => {
      Object.values(wstate).forEach(s => clearTimeout(s.timer));
      for (const k in wstate) delete wstate[k];
      cfg.widgets = list || [];
      $("widgets").innerHTML = cfg.widgets.map(w => `<div class="rs-w" data-w="${esc(w.id)}"><button class="rs-wpill" aria-expanded="false" title="${esc(w.title || w.id)}"></button><div class="rs-wcard" role="dialog" aria-label="${esc(w.title || w.id)}"></div></div>`).join("");
      cfg.widgets.forEach(w => { wstate[w.id] = {open: false}; drawWidget(w); pollWidget(w); });
    };
    $("widgets").addEventListener("click", e => {
      const box = e.target.closest("[data-w]"); if (!box || !e.target.closest(".rs-wpill")) return;
      const w = cfg.widgets.find(x => x.id === box.dataset.w), st = wstate[w.id];
      cfg.widgets.forEach(x => { if (x !== w && wstate[x.id].open) { wstate[x.id].open = false; root.querySelector(`[data-w="${CSS.escape(x.id)}"]`).classList.remove("open"); } });
      st.open = !st.open; box.classList.toggle("open", st.open); box.querySelector(".rs-wpill").setAttribute("aria-expanded", st.open); drawWidget(w);
    });
    const closeCards = () => cfg.widgets.forEach(w => { const st = wstate[w.id]; if (st && st.open) { st.open = false; root.querySelector(`[data-w="${CSS.escape(w.id)}"]`).classList.remove("open"); } });
    document.addEventListener("pointerdown", e => { if (!e.target.closest(".rs-w")) closeCards(); });
    addEventListener("blur", closeCards);   /* a click inside the ④ iframe blurs this window */
    ctx.setWidgets(cfg.widgets);

    /* notifications: bell + badge in ①, card with search, sections by date, stacked groups.
       shell.notify({title, body, group, icon, level, time, href, tab: {kind, opts}}) -> id. Data only; persisted when cfg.notifications.persist. */
    const NC = cfg.notifications || {};
    let notes = NC.persist !== false && Array.isArray(S.notes) ? S.notes : [];
    const expanded = new Set();
    const keepNotes = () => { if (notes.length > (NC.max || 200)) notes = notes.slice(-(NC.max || 200)); if (NC.persist !== false) { S.notes = notes; save(); } };
    const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? "now" : s < 3600 ? Math.floor(s / 60) + "m ago" : s < 86400 ? Math.floor(s / 3600) + "h ago" : Math.floor(s / 86400) + "d ago"; };
    const section = t => { const d = new Date(t), now = new Date(), day = 864e5, start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      return t >= start ? "Today" : t >= start - 6 * day ? "This week" : d.toLocaleString("en", {month: "short", year: "numeric"}).toUpperCase(); };
    function drawBadge() { const n = notes.filter(x => !x.read).length; const b = $("badge"); b.hidden = !n; b.textContent = n > 99 ? "99+" : n; }
    function drawNotes() {
      drawBadge(); if ($("ncard").hidden) return;
      const q = $("nsearch").value.trim().toLowerCase();
      const hit = notes.filter(n => !q || (n.title + " " + (n.body || "")).toLowerCase().includes(q));
      const groups = new Map();   // group key -> items, newest first
      for (const n of [...hit].sort((a, b) => b.time - a.time)) { const k = n.group || n.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
      if (!groups.size) { $("nlist").innerHTML = `<div class="rs-nempty">${q ? "No match." : "No notifications."}</div>`; return; }
      let sec = null, html = "";
      const card = (n, count, key, sub) => `<div class="rs-ni${n.read ? "" : " unread"}${count > 1 ? " stack" : ""}${sub ? " sub" : ""}" data-nid="${esc(n.id)}"${key ? ` data-ngroup="${esc(key)}"` : ""} tabindex="0">
        <span class="rs-nic${n.level ? " " + esc(n.level) : ""}">${ICON[n.icon] || ICON.info}</span>
        <div class="rs-nt"><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ""}</div>
        <div class="rs-nm"><small>${esc(ago(n.time))}</small>${count > 1 ? `<em>${count}</em>` : ""}${n.read ? "" : "<i></i>"}</div>
        <button class="rs-nx" data-ndel="${esc(key || n.id)}" title="Dismiss" aria-label="Dismiss">×</button></div>`;
      for (const [k, items] of groups) {
        const top = items[0], s2 = section(top.time);
        if (s2 !== sec) { html += `<div class="rs-nsec">${esc(s2)}</div>`; sec = s2; }
        const open = expanded.has(k) && items.length > 1;
        const lead = Object.assign({}, top, {read: items.every(x => x.read)});
        html += card(lead, open ? 0 : items.length, items.length > 1 ? k : "", false);
        if (open) html += items.map(n => card(n, 0, "", true)).join("");
      }
      $("nlist").innerHTML = html;
    }
    let nseq = 0;
    ctx.notify = n => {
      const item = {id: n.id || `n${Date.now().toString(36)}${(nseq++).toString(36)}`, title: String(n.title || ""), body: n.body ? String(n.body) : "",
        group: n.group ? String(n.group) : "", icon: n.icon || "", level: ["ok", "warn", "bad", "info"].includes(n.level) ? n.level : "",
        time: +n.time || Date.now(), read: !!n.read, href: n.href || "", tab: n.tab || null};
      notes = notes.filter(x => x.id !== item.id); notes.push(item); keepNotes(); drawNotes();
      if (!item.read) ctx.sound("notify");
      return item.id;
    };
    ctx.notifications = {
      list: () => notes.slice(), markRead: () => { notes.forEach(n => { n.read = true; }); keepNotes(); drawNotes(); },
      clear: () => { notes = []; expanded.clear(); keepNotes(); drawNotes(); },
      remove: id => { notes = notes.filter(n => n.id !== id && (n.group || n.id) !== id); keepNotes(); drawNotes(); },
    };
    const openNotes = on => { $("ncard").hidden = !on; $("bell").setAttribute("aria-expanded", on); if (on) { drawNotes(); $("nsearch").focus(); } };
    $("bell").addEventListener("click", e => { e.stopPropagation(); openNotes($("ncard").hidden); });
    $("nsearch").addEventListener("input", drawNotes);
    $("ncard").addEventListener("keydown", e => {
      if (e.key === "Escape") { openNotes(false); $("bell").focus(); }
      else if (e.key === "Enter" && e.target.matches(".rs-ni")) e.target.click();
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...$("nlist").querySelectorAll(".rs-ni")];
        if (!items.length) return;
        const idx = items.indexOf(document.activeElement);
        items[e.key === "ArrowDown" ? (idx < items.length - 1 ? idx + 1 : 0) : (idx > 0 ? idx - 1 : items.length - 1)].focus();
      }
    });
    $("ncard").addEventListener("click", e => {
      const a = e.target.closest("[data-nact]"); if (a) { a.dataset.nact === "read" ? ctx.notifications.markRead() : ctx.notifications.clear(); return; }
      const d = e.target.closest("[data-ndel]"); if (d) { e.stopPropagation(); ctx.notifications.remove(d.dataset.ndel); return; }
      const it = e.target.closest("[data-nid]"); if (!it) return;
      if (it.dataset.ngroup) { const k = it.dataset.ngroup; expanded.has(k) ? expanded.delete(k) : expanded.add(k); drawNotes(); return; }
      const n = notes.find(x => x.id === it.dataset.nid); if (!n) return;
      n.read = true; keepNotes(); drawNotes();
      if (cfg.onNotificationClick && cfg.onNotificationClick(n, ctx) === false) return;
      if (n.tab && n.tab.kind) { openNotes(false); try { ctx.openTab(n.tab.kind, n.tab.opts || {}); } catch (err) { alert(err.message || err); } }
      else if (n.href) { openNotes(false); ctx.go(n.href); }
    });
    document.addEventListener("pointerdown", e => { if (!e.target.closest(".rs-nwrap")) openNotes(false); });
    addEventListener("blur", () => openNotes(false));
    drawBadge();

    /* rail + list */
    let view = cfg.views.includes(S.view) ? S.view : cfg.views[0];
    const views = () => cfg.views.map(id => viewKinds[id]).filter(v => v && (!v.enabled || v.enabled(ctx)));
    function rail() {
      $("rail").innerHTML = views().map(v => `<button title="${esc(v.title)}" aria-label="${esc(v.title)}" aria-pressed="${v.id === view}" data-view="${v.id}">${v.icon}${v.badge && v.badge(ctx) ? '<span class="rs-badge"></span>' : ""}</button>`).join("");
    }
    function list() { const v = viewKinds[view]; if (v) v.render($("list"), ctx); }
    ctx.refresh = () => { rail(); list(); };
    $("rail").addEventListener("click", e => {
      const b = e.target.closest("[data-view]"); if (!b) return;
      const same = b.dataset.view === view; view = b.dataset.view; S.view = view; save(); rail(); list();
      if (same || phone()) setList(frame.classList.contains("nolist")); else setList(true);
    });
    $("list").addEventListener("click", e => { const v = viewKinds[view]; if (v && v.click) v.click(e, ctx); });

    /* main page (same-origin pages get the section rail) */
    ctx.curHref = S.href || cfg.home || (cfg.apps.find(a => a.embed) || {}).href || "about:blank";
    /* ④ shows either the iframe page or a registered main view ("rs:<kind>/<arg>"); main views stay alive while hidden */
    const mains = {};
    function showMain(href) {
      const m = /^rs:([\w-]+)(?:\/(.*))?$/.exec(href || ""), mk = m && mainKinds[m[1]];
      Object.values(mains).forEach(x => { x.el.hidden = true; });
      if (!mk) { $("page").hidden = false; if ($("page").getAttribute("src") !== href) $("page").src = href; return; }
      $("page").hidden = true; $("marks").hidden = true; $("tip").classList.remove("show");
      let x = mains[href];
      if (!x) { const el = document.createElement("div"); el.className = "rs-mainview"; root.querySelector(".rs-main").appendChild(el);
        x = mains[href] = {el, kind: m[1], arg: m[2] || ""}; mk.create(el, ctx, x.arg); }
      x.el.hidden = false; if (mk.show) requestAnimationFrame(() => mk.show(x.el, ctx, x.arg));
    }
    ctx.closeMain = href => { const x = mains[href]; if (!x) return; const mk = mainKinds[x.kind]; if (mk.destroy) try { mk.destroy(x.el, ctx, x.arg); } catch (_) {} x.el.remove(); delete mains[href]; };
    ctx.go = href => { ctx.curHref = href; S.href = href; save(); showMain(href); list(); if (phone()) setList(false); };
    ctx.openApp = a => a.embed ? ctx.go(a.href) : window.open(a.href, "_blank", "noopener");
    let secs = [];
    $("page").addEventListener("load", () => {
      let doc = null; try { doc = $("page").contentDocument; } catch (_) {}
      secs = doc ? [...doc.querySelectorAll(cfg.sectionSelector || "main h1, main h2, [data-rs-section]")] : [];
      $("marks").hidden = secs.length < 3;
      $("marks").innerHTML = secs.map((_, i) => `<i data-sec="${i}"></i>`).join("");
      if (doc) {
        doc.addEventListener("scroll", mark, {passive: true});
        doc.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && "kbj".includes(e.key.toLowerCase())) { e.preventDefault(); keys(e); } });
      }
      mark();
    });
    const curSec = () => { let c = 0; secs.forEach((s, i) => { if (s.getBoundingClientRect().top < 120) c = i; }); return c; };
    function mark() { const c = curSec(); [...$("marks").children].forEach((m, i) => m.classList.toggle("on", i === c)); }
    $("marks").addEventListener("mousemove", e => {
      const m = e.target.closest("[data-sec]"); if (!m) return;
      const i = +m.dataset.sec, t = s => s ? esc(s.textContent.trim()) : "";
      [...$("marks").children].forEach(x => x.classList.toggle("hov", x === m));
      const r = m.getBoundingClientRect(), base = $("page").getBoundingClientRect();
      const row = (k, cls) => secs[k] ? `<div class="${cls}"><b>#${k + 1}</b>${t(secs[k])}</div>` : "";
      const when = secs[i].getAttribute("data-rs-time") || "";
      $("tip").innerHTML = row(i - 1, "") + row(i, "cur") + row(i + 1, "") +
        `<div class="foot"><span>Section ${i + 1} of ${secs.length}</span>${when ? `<span>${esc(when)}</span>` : ""}</div>`;
      $("tip").style.top = Math.max(8, r.top - base.top - 30) + "px"; $("tip").classList.add("show");
    });
    $("marks").addEventListener("mouseleave", () => { $("tip").classList.remove("show"); [...$("marks").children].forEach(x => x.classList.remove("hov")); });
    $("marks").addEventListener("click", e => { const m = e.target.closest("[data-sec]"); if (m) secs[+m.dataset.sec].scrollIntoView({behavior: "smooth", block: "start"}); });

    /* command box */
    let hits = [], hsel = 0;
    function search(q) {
      q = q.trim().toLowerCase();
      const all = [...cfg.apps.map(a => ({label: a.name, sub: a.group || "", run: () => ctx.openApp(a)})),
        ...cfg.hosts.filter(h => h.terminal).map(h => ({label: "terminal " + h.id, sub: h.state || "", run: () => ctx.openTab("term", {host: h.id})})),
        ...["left", "right", "bottom"].map(d => ({label: "dock " + d, sub: "move the tab panel", run: () => { ctx.setDock(d); setRight(true); }})),
        ...(cfg.sound === false ? [] : [{label: S.mute ? "sound on" : "sound off", sub: "toggle UI sounds", run: () => { ctx.setMute(!S.mute); if (!S.mute) ctx.sound("tabOpen"); }}]),
        ...(cfg.commands || [])];
      hits = q ? all.filter(x => (x.label + " " + x.sub).toLowerCase().includes(q)).slice(0, 8) : []; hsel = 0; drawHits();
    }
    function drawHits() { $("hits").hidden = !hits.length; $("hits").innerHTML = hits.map((x, i) => `<div class="rs-hit${i === hsel ? " sel" : ""}" role="option" data-hit="${i}">${esc(x.label)}<small>${esc(x.sub)}</small></div>`).join(""); }
    const cmd = $("cmd");
    cmd.addEventListener("input", e => search(e.target.value));
    cmd.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { hsel = Math.min(hsel + 1, hits.length - 1); drawHits(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { hsel = Math.max(hsel - 1, 0); drawHits(); e.preventDefault(); }
      else if (e.key === "Enter" && hits[hsel]) { hits[hsel].run(); cmd.value = ""; search(""); cmd.blur(); }
      else if (e.key === "Escape") { cmd.value = ""; search(""); cmd.blur(); }
    });
    $("hits").addEventListener("mousedown", e => { const h = e.target.closest("[data-hit]"); if (h) { e.preventDefault(); hits[+h.dataset.hit].run(); cmd.value = ""; search(""); } });
    cmd.addEventListener("blur", () => setTimeout(() => { $("hits").hidden = true; }, 100));
    function keys(e) {
      const k = e.key.toLowerCase();
      if (k === "k") { e.preventDefault(); cmd.focus(); }
      else if (k === "b") { e.preventDefault(); setList(frame.classList.contains("nolist")); }
      else if (k === "j") { e.preventDefault(); setRight(frame.classList.contains("noright")); }
      else if (k === ".") { e.preventDefault(); focusMode(); }
    }
    /* focus: hide list + right panel; press again to bring back what was open */
    let before = null;
    function focusMode() {
      const open = !frame.classList.contains("nolist") || !frame.classList.contains("noright");
      if (open) { before = {list: !frame.classList.contains("nolist"), right: !frame.classList.contains("noright")}; setList(false); setRight(false); }
      else { const b = before || {list: true, right: true}; setList(b.list); setRight(b.right); before = null; }
    }
    $("tFocus").onclick = focusMode;
    addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && "kbj.".includes(e.key.toLowerCase())) keys(e); });

    /* right panel: tabs of registered kinds */
    const tabs = []; let cur = -1;
    function drawTabs() {
      $("tabs").innerHTML = tabs.map((t, i) => `<div class="rs-tab${i === cur ? " on" : ""}" role="tab" aria-selected="${i === cur}" data-tab="${i}" title="${esc(t.title)}">${tabKinds[t.kind].icon} ${esc(t.label)}${t.dirty ? ' <span class="rs-dirty">●</span>' : ""}<button class="x" data-close="${i}" aria-label="Close">×</button></div>`).join("") +
        (newItems().length ? `<button class="rs-tab add" data-newtab="1" title="New tab" aria-label="New tab" aria-haspopup="menu">${ICON.plus}</button>` : "");
      tabs.forEach((t, i) => t.el.classList.toggle("on", i === cur));
      $("empty").style.display = tabs.length ? "none" : "";
      const t = tabs[cur]; const k = t && tabKinds[t.kind];
      if (k && k.show) requestAnimationFrame(() => k.show(t, ctx));
    }
    function fitCur() { const t = tabs[cur]; const k = t && tabKinds[t.kind]; if (k && k.fit) try { k.fit(t, ctx); } catch (_) {} }
    addEventListener("resize", fitCur);
    $("tabs").addEventListener("click", e => {
      const c = e.target.closest("[data-close]"); if (c) { e.stopPropagation(); ctx.closeTab(+c.dataset.close); return; }
      const t = e.target.closest("[data-tab]"); if (t) { cur = +t.dataset.tab; drawTabs(); return; }
      const b = e.target.closest("[data-newtab]"); if (b) { e.stopPropagation(); toggleNew(b); }
    });

    /* "+" menu: every tab kind with `menu` plus cfg.newTab entries. Item: {label, group, icon, kind, opts}. */
    function newItems() {
      const out = [];
      for (const [kind, k] of Object.entries(tabKinds)) for (const m of [].concat(k.menu || [])) {
        if (m.enabled && !m.enabled(ctx)) continue;
        out.push({label: m.label, group: m.group || "", icon: m.icon || k.icon, order: m.order || 50, kind, opts: m.opts});
      }
      for (const m of cfg.newTab || []) out.push({group: "", order: 50, icon: (tabKinds[m.kind] || {}).icon || "", ...m});
      return out.filter(m => tabKinds[m.kind]).sort((a, b) => a.group.localeCompare(b.group) || a.order - b.order || a.label.localeCompare(b.label));
    }
    let menuItems = [];
    function toggleNew(btn) {
      const menu = $("newmenu"); if (!menu.hidden) { menu.hidden = true; return; }
      menuItems = newItems(); let g = null;
      menu.innerHTML = menuItems.map((m, i) => { const sep = g !== null && m.group !== g ? '<div class="rs-msep"></div>' : ""; g = m.group;
        return `${sep}<button class="rs-mi" role="menuitem" data-mi="${i}">${m.icon}<span>${esc(m.label)}</span></button>`; }).join("");
      const r = btn.getBoundingClientRect(), base = $("newmenu").parentElement.getBoundingClientRect();
      menu.style.top = (r.bottom - base.top + 4) + "px"; menu.style.left = Math.max(4, Math.min(r.left - base.left, base.width - 240)) + "px";
      menu.hidden = false; const f = menu.querySelector(".rs-mi"); if (f) f.focus();
    }
    $("newmenu").addEventListener("click", async e => {
      const it = e.target.closest("[data-mi]"); if (!it) return; $("newmenu").hidden = true;
      const m = menuItems[+it.dataset.mi];
      try { const o = typeof m.opts === "function" ? await m.opts(ctx) : m.opts || {}; if (o) ctx.openTab(m.kind, o); } catch (err) { alert(err.message || err); }
    });
    $("newmenu").addEventListener("keydown", e => {
      const items = [...$("newmenu").querySelectorAll(".rs-mi")], i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { $("newmenu").hidden = true; }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
    });
    document.addEventListener("pointerdown", e => { if (!e.target.closest(".rs-newmenu,[data-newtab]")) $("newmenu").hidden = true; });
    addEventListener("blur", () => { $("newmenu").hidden = true; });
    ctx.newTabItems = newItems;
    /* panel options: dock left / right / bottom, hide */
    const DOCK_ITEMS = [["left", "dockL", "Dock panel to the left"], ["right", "dockR", "Dock panel to the right"], ["bottom", "dockB", "Dock panel to the bottom"]];
    $("more").addEventListener("click", e => {
      e.stopPropagation(); const m = $("moremenu"); if (!m.hidden) { m.hidden = true; return; }
      m.innerHTML = DOCK_ITEMS.map(([d, ic, label]) => `<button class="rs-mi${ctx.dock() === d ? " on" : ""}" role="menuitemradio" aria-checked="${ctx.dock() === d}" data-dock="${d}">${ICON[ic]}<span>${label}</span></button>`).join("") +
        `<div class="rs-msep"></div><button class="rs-mi" role="menuitem" data-hidepanel="1">${ICON.panel}<span>Hide panel (Ctrl+J)</span></button>`;
      const base = m.parentElement.getBoundingClientRect(); m.style.top = "36px"; m.style.left = Math.max(4, base.width - 236) + "px";
      m.hidden = false; m.querySelector(".rs-mi").focus();
    });
    $("moremenu").addEventListener("click", e => {
      const d = e.target.closest("[data-dock]"), h = e.target.closest("[data-hidepanel]"); if (!d && !h) return;
      $("moremenu").hidden = true; if (d) ctx.setDock(d.dataset.dock); else setRight(false);
    });
    $("moremenu").addEventListener("keydown", e => { if (e.key === "Escape") $("moremenu").hidden = true; });
    document.addEventListener("pointerdown", e => { if (!e.target.closest('[data-rs="moremenu"],[data-rs="more"]')) $("moremenu").hidden = true; });
    addEventListener("blur", () => { $("moremenu").hidden = true; });
    ctx.openTab = (kind, opts) => {
      const k = tabKinds[kind]; if (!k) throw new Error("unknown tab kind " + kind);
      if (k.key) { const key = k.key(opts); const i = tabs.findIndex(t => t.kind === kind && t.key === key); if (i >= 0) { cur = i; setRight(true); drawTabs(); return tabs[i]; } }
      const el = document.createElement("div"); el.className = "rs-pane"; $("panes").appendChild(el);
      const t = Object.assign({kind, el, label: kind, title: kind, dirty: false, key: k.key ? k.key(opts) : null}, opts);
      tabs.push(t); cur = tabs.length - 1; setRight(true); ctx.sound("tabOpen");
      Promise.resolve(k.create(t, ctx)).then(() => { drawTabs(); persist(); }).catch(err => { ctx.closeTab(tabs.indexOf(t), true); alert(err.message || err); });
      drawTabs(); return t;
    };
    ctx.closeTab = (i, force) => {
      const t = tabs[i]; if (!t) return; const k = tabKinds[t.kind];
      if (!force && t.dirty && !confirm(`${t.label} has unsaved changes. Close anyway?`)) return;
      if (k.destroy) try { k.destroy(t, ctx); } catch (_) {}
      t.el.remove(); tabs.splice(i, 1); cur = Math.min(cur, tabs.length - 1); drawTabs(); persist(); if (!force) ctx.sound("tabClose");
    };
    ctx.updateTab = () => drawTabs();
    ctx.curTab = () => tabs[cur];
    function persist() { S.open = tabs.filter(t => tabKinds[t.kind].restore).map(t => ({kind: t.kind, ...tabKinds[t.kind].restore(t)})); save(); }
    addEventListener("beforeunload", e => { if (tabs.some(t => t.dirty)) { e.preventDefault(); e.returnValue = ""; } });

    /* boot */
    if (/^rs:/.test(ctx.curHref) && !mainKinds[(/^rs:([\w-]+)/.exec(ctx.curHref) || [])[1]]) ctx.curHref = cfg.home || (cfg.apps.find(a => a.embed) || {}).href || "about:blank";
    rail(); list(); showMain(ctx.curHref);
    (S.open || []).forEach(o => { try { ctx.openTab(o.kind, o); } catch (_) {} });
    drawTabs(); booted = true;
    return {
      openTab: ctx.openTab, go: ctx.go, setStatus: ctx.setStatus, setWidgets: ctx.setWidgets, setDock: ctx.setDock, notify: ctx.notify, notifications: ctx.notifications, setList, setRight, sound: ctx.sound, setMute: ctx.setMute,
      setHosts: hs => { cfg.hosts = hs; ctx.refresh(); drawTabs(); },
      setApps: as => { cfg.apps = as; ctx.refresh(); },
    };
  }

  /* ------------------------------------------------------------ built-in views */
  viewKinds.apps = {
    id: "apps", icon: ICON.apps, title: "Apps",
    render(el, c) {
      const groups = [...new Set(c.cfg.apps.map(a => a.group || ""))];
      el.innerHTML = `<div class="rs-h">Apps · ${c.cfg.apps.length}</div>` + groups.map(g => (g ? `<div class="rs-grp">${esc(g)}</div>` : "") +
        c.cfg.apps.map((a, i) => [a, i]).filter(([a]) => (a.group || "") === g).map(([a, i]) => `<div class="rs-it${a.embed && a.href === c.curHref ? " on" : ""}" data-app="${i}">
          <div class="t">${esc(a.name)}<small>${esc(a.what || "")}</small></div>${a.embed ? "" : '<span class="rs-ext">↗</span>'}</div>`).join("")).join("");
    },
    click(e, c) { const a = e.target.closest("[data-app]"); if (a) c.openApp(c.cfg.apps[+a.dataset.app]); },
  };
  viewKinds.terminals = {
    id: "terminals", icon: ICON.term, title: "Terminals",
    enabled: c => c.cfg.hosts.some(h => h.terminal || h.url),
    badge: c => c.cfg.hosts.some(h => h.state === "running" || h.state === "up"),
    render(el, c) {
      const groups = [...new Set(c.cfg.hosts.map(h => h.group || ""))];
      el.innerHTML = `<div class="rs-h">Terminals</div>` + groups.map(g => (g ? `<div class="rs-grp">${esc(g)}</div>` : "") +
        c.cfg.hosts.filter(h => (h.group || "") === g).map(h => `<div class="rs-it" data-host="${esc(h.id)}"><span class="rs-st ${esc(h.state || "")}"></span>
          <div class="t">${esc(h.name || h.id)}<small>${esc(h.state || "")}${h.terminal ? " · open tab" : " · new window"}</small></div>${h.terminal ? "" : '<span class="rs-ext">↗</span>'}</div>`).join("")).join("");
    },
    click(e, c) {
      const x = e.target.closest("[data-host]"); if (!x) return;
      const h = c.cfg.hosts.find(y => y.id === x.dataset.host);
      if (!h.terminal) return window.open(h.url, "_blank", "noopener");
      if (h.state && !["running", "up", "unknown"].includes(h.state)) return alert(`${h.id} is ${h.state}. Start it first.`);
      c.openTab("term", {host: h.id});
    },
  };
  viewKinds.files = {
    id: "files", icon: ICON.files, title: "Files",
    enabled: c => !!c.files && c.cfg.hosts.some(h => h.files),
    render(el, c) {
      const hs = c.cfg.hosts.filter(h => h.files);
      if (!c.S.fsHost || !hs.some(h => h.id === c.S.fsHost)) c.S.fsHost = hs[0] && hs[0].id;
      const host = c.S.fsHost, d = c._dir;
      let body = `<div class="rs-pad">Loading…</div>`;
      if (d && d.host === host) body = d.error ? `<div class="rs-pad">${esc(d.error)}</div>` :
        `<div class="rs-crumb" title="${esc(d.path)}"><bdi>${esc(d.path)}</bdi></div>` + (d.parent ? `<div class="rs-it" data-fdir="${esc(d.parent)}"><div class="t">..</div></div>` : "") +
        d.entries.filter(x => !x.name.startsWith(".")).map(x => { const p = d.path.replace(/\/$/, "") + "/" + x.name;
          return x.dir ? `<div class="rs-it" data-fdir="${esc(p)}"><div class="t rs-fi">${ICON.folder}${esc(x.name)}</div></div>`
                       : `<div class="rs-it" data-ffile="${esc(p)}"><div class="t rs-fi">${ICON.file}<span>${esc(x.name)}<small>${size(x.size)}</small></span></div></div>`; }).join("");
      el.innerHTML = `<div class="rs-h">Files</div><div class="rs-chips">${hs.map(h => `<button class="rs-chip${h.id === host ? " on" : ""}" data-fhost="${esc(h.id)}">${esc(h.id)}</button>`).join("")}</div>${body}`;
      if (!d || d.host !== host) { const h = hs.find(x => x.id === host); if (h) this.browse(c, c.S["path_" + h.id] || h.home || "~"); }
    },
    browse(c, path) {
      const host = c.S.fsHost; c._dir = {host, path, entries: []};
      c.files.list(host, path).then(j => { c._dir = {host, path: j.path, parent: j.parent, entries: j.entries}; c.S["path_" + host] = j.path; c.save(); c.refresh(); })
        .catch(err => { c._dir = {host, path, error: err.message}; c.refresh(); });
    },
    click(e, c) {
      const fh = e.target.closest("[data-fhost]"); if (fh) { c.S.fsHost = fh.dataset.fhost; c._dir = null; c.save(); c.refresh(); return; }
      const fd = e.target.closest("[data-fdir]"); if (fd) { this.browse(c, fd.dataset.fdir); return; }
      const ff = e.target.closest("[data-ffile]"); if (ff) { c.openTab(MEDIA.test(ff.dataset.ffile) ? "media" : "file", {host: c.S.fsHost, path: ff.dataset.ffile}); if (c.phone()) c.setList(false); }
    },
  };
  const MEDIA = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|mp3|wav|pdf)$/i;

  /* ------------------------------------------------------------ built-in tab kinds */
  tabKinds.term = {
    icon: ICON.term,
    menu: {label: "Terminal", group: "b-tools", order: 10, enabled: c => !!c.terminal && c.cfg.hosts.some(h => h.terminal),
      opts: c => { const t0 = c.curTab(); const h = (t0 && t0.host && c.cfg.hosts.find(x => x.id === t0.host && x.terminal)) || c.cfg.hosts.find(x => x.terminal); return {host: h.id}; }},
    create(t, c) {
      const h = c.cfg.hosts.find(x => x.id === t.host);
      if (!global.Terminal || !c.terminal) throw new Error("terminal tabs need xterm.js and a terminal adapter");
      const n = 1 + c.root.querySelectorAll(`.rs-pane[data-host="${CSS.escape(t.host)}"]`).length;
      t.el.dataset.host = t.host; t.label = n > 1 ? `${t.host} (${n})` : t.host; t.title = h ? h.name || h.id : t.host;
      t.term = new global.Terminal({cursorBlink: true, fontSize: 13, fontFamily: "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace", theme: {background: "#101114"}, scrollback: 5000});
      t.fitter = new global.FitAddon.FitAddon(); t.term.loadAddon(t.fitter); t.term.open(t.el);
      this.connect(t, c);
    },
    connect(t, c) {
      const conn = c.terminal.connect(t.host, t.term, {
        open: () => { try { t.fitter.fit(); } catch (_) {} },
        title: s => { t.title = s; },
        close: () => { c.sound("disconnect"); const b = document.createElement("button"); b.className = "rs-dead"; b.textContent = "Disconnected · reconnect";
          b.onclick = () => { b.remove(); t.term.reset(); this.connect(t, c); }; t.el.appendChild(b); dispose(); },
      });
      const subs = [t.term.onData(conn.input), t.term.onBinary(conn.input), t.term.onResize(({cols, rows}) => conn.resize(cols, rows))];
      if (t.term.onBell) subs.push(t.term.onBell(() => c.sound("bell")));
      const dispose = () => subs.forEach(s => s.dispose());
      t.conn = conn;
    },
    show(t) { try { t.fitter.fit(); } catch (_) {} t.term.focus(); },
    fit(t) { t.fitter.fit(); },
    destroy(t) { try { t.conn.close(); } catch (_) {} t.term.dispose(); },
  };
  tabKinds.media = {
    icon: ICON.media, key: o => o.host + ":" + o.path,
    create(t, c) {
      t.label = t.path.split("/").pop(); t.title = `${t.host}:${t.path}`; t.el.className = "rs-pane file";
      const url = c.files.rawUrl(t.host, t.path);
      const tag = /\.(mp4|webm|mov)$/i.test(t.path) ? `<video src="${esc(url)}" controls></video>` : /\.(mp3|wav)$/i.test(t.path) ? `<audio src="${esc(url)}" controls></audio>`
        : /\.pdf$/i.test(t.path) ? `<a href="${esc(url)}" target="_blank" rel="noopener">Open PDF ↗</a>` : `<img src="${esc(url)}" alt="${esc(t.label)}">`;
      t.el.innerHTML = `<div class="rs-ftool"><span class="rs-fpath"><bdi>${esc(t.title)}</bdi></span></div><div class="rs-fbody"><div class="rs-fprev media">${tag}</div></div>`;
    },
  };
  tabKinds.file = {
    icon: ICON.file, key: o => o.host + ":" + o.path, restore: t => ({host: t.host, path: t.path}),
    async create(t, c) {
      const j = await c.files.read(t.host, t.path);
      Object.assign(t, {path: j.path, label: j.path.split("/").pop(), title: `${t.host}:${j.path}`, orig: j.text, sha: j.sha, mode: "edit"});
      t.el.className = "rs-pane file";
      t.el.innerHTML = `<div class="rs-ftool"><button data-mode="edit" class="on">Edit</button><button data-mode="preview">Preview</button><button data-mode="review">Review</button>
        <span class="rs-fpath" title="${esc(t.title)}"><bdi>${esc(t.title)}</bdi></span><span class="rs-fmsg"></span><button class="save" disabled>Save</button></div>
        <div class="rs-fbody"><div class="rs-fedit"></div><div class="rs-fprev" hidden></div><div class="rs-frev" hidden></div></div>`;
      const onChange = text => { const d = text !== t.orig; if (d !== t.dirty) { t.dirty = d; t.el.querySelector(".save").disabled = !d; c.updateTab(); } };
      t.ed = makeEditor(t.el.querySelector(".rs-fedit"), j.text, j.path, onChange, () => this.save(t, c));
      t.el.querySelector(".rs-ftool").addEventListener("click", e => {
        const m = e.target.closest("[data-mode]"); if (m) this.mode(t, m.dataset.mode, c);
        if (e.target.closest(".save")) this.save(t, c);
      });
    },
    show(t) { if (t.mode === "edit") t.ed.focus(); },
    destroy(t) { t.ed.destroy(); },
    mode(t, mode, c) {
      t.mode = mode; const text = t.ed.get();
      t.el.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
      t.el.querySelector(".rs-fedit").hidden = mode !== "edit";
      const pv = t.el.querySelector(".rs-fprev"), rv = t.el.querySelector(".rs-frev");
      pv.hidden = mode !== "preview"; rv.hidden = mode !== "review";
      if (mode === "preview") pv.innerHTML = "", preview(pv, t.path, text);
      if (mode === "review") review(rv, t.orig, text, () => { t.ed.set(t.orig); this.mode(t, "edit", c); });
      c.updateTab();
    },
    async save(t, c) {
      if (!t.dirty) return;
      const msg = t.el.querySelector(".rs-fmsg"), text = t.ed.get(); msg.textContent = "Saving…";
      try {
        const j = await c.files.write(t.host, t.path, text, t.sha);
        Object.assign(t, {orig: text, sha: j.sha, dirty: false}); t.el.querySelector(".save").disabled = true; msg.textContent = "Saved · old copy in .bak"; c.updateTab(); c.sound("saved");
        setTimeout(() => { if (msg.textContent.startsWith("Saved")) msg.textContent = ""; }, 4000);
      } catch (err) {
        c.sound("error");
        msg.textContent = err.status === 409 ? "Changed on disk since you opened it. Copy your edits, then reopen." : "Save failed: " + err.message;
      }
    },
  };

  function makeEditor(el, text, path, onChange, onSave) {
    const E = global.RSEditor;
    if (E) {
      const dark = matchMedia("(prefers-color-scheme:dark)").matches;
      const ext = (path.split(".").pop() || "").toLowerCase(), L = E.langs[ext];
      const view = new E.EditorView({parent: el, state: E.EditorState.create({doc: text, extensions: [
        E.basicSetup, E.keymap.of([E.indentWithTab, {key: "Mod-s", preventDefault: true, run: () => { onSave(); return true; }}]),
        ...(L ? [L()] : []), ...(dark ? [E.oneDark] : []),
        E.EditorView.updateListener.of(u => { if (u.docChanged) onChange(u.state.doc.toString()); })]})});
      return {get: () => view.state.doc.toString(), set: s => view.dispatch({changes: {from: 0, to: view.state.doc.length, insert: s}}), focus: () => view.focus(), destroy: () => view.destroy()};
    }
    const ta = document.createElement("textarea"); ta.value = text; ta.spellcheck = false; el.appendChild(ta);
    ta.addEventListener("input", () => onChange(ta.value));
    ta.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); onSave(); } });
    return {get: () => ta.value, set: s => { ta.value = s; onChange(s); }, focus: () => ta.focus(), destroy: () => ta.remove()};
  }
  function preview(pv, path, text) {
    const ext = path.split(".").pop().toLowerCase(), E = global.RSEditor;
    if (ext === "md" && E && E.marked) pv.innerHTML = `<div class="rs-md">${sanitize(E.marked.parse(text))}</div>`;
    else if (ext === "html" || ext === "htm") { const f = document.createElement("iframe"); f.setAttribute("sandbox", ""); f.srcdoc = text; pv.appendChild(f); }
    else if (ext === "json") { try { pv.innerHTML = `<pre>${esc(JSON.stringify(JSON.parse(text), null, 2))}</pre>`; } catch (e) { pv.innerHTML = `<pre>Invalid JSON: ${esc(e.message)}</pre>`; } }
    else pv.innerHTML = `<div class="rs-pad">No preview for this file type. md, html, json, images and video have one.</div>`;
  }
  function review(rv, a, b, revert) {
    const E = global.RSEditor;
    const parts = E && E.diffLines ? E.diffLines(a, b) : (a === b ? [{value: a}] : [{removed: true, value: a}, {added: true, value: b}]);
    const n = parts.filter(p => p.added || p.removed).length;
    rv.innerHTML = `<div class="rs-rhead">${n ? `${n} change(s) since opened · <button data-revert="1">Revert all</button>` : "No changes"}</div><pre>` + parts.map(p => {
      const cls = p.added ? "add" : p.removed ? "del" : "same", sign = p.added ? "+" : p.removed ? "-" : " ";
      let lines = p.value.replace(/\n$/, "").split("\n"); if (cls === "same" && lines.length > 6) lines = [...lines.slice(0, 3), "…", ...lines.slice(-3)];
      return lines.map(l => `<span class="${cls}">${sign} ${esc(l)}</span>`).join("\n"); }).join("\n") + "</pre>";
    const r = rv.querySelector("[data-revert]"); if (r) r.onclick = revert;
  }
  function sanitize(h) {
    const d = new DOMParser().parseFromString(h, "text/html");
    d.querySelectorAll("script,iframe,object,embed,style,link,meta,form,base").forEach(n => n.remove());
    d.querySelectorAll("*").forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || /^\s*(javascript|data):/i.test(a.value)) n.removeAttribute(a.name); }));
    return d.body.innerHTML;
  }

  /* embedded pages: call RailShell.embed() (or include the one-liner in SPEC.md) */
  function embed() { if (global.top !== global.self) document.documentElement.classList.add("rs-embed"); }

  global.RailShell = {
    version: "0.1.0", mount, icons: ICON, svg, embed, adapters: {httpFiles, ttydTerminal}, sounds: SOUNDS, playSound,
    registerView: (id, v) => { viewKinds[id] = Object.assign({id}, v); },
    registerTabKind: (id, k) => { tabKinds[id] = k; },
    registerMain: (id, k) => { mainKinds[id] = k; },   /* ctx.go("rs:id/arg") shows it in ④ */
  };
})(window);
