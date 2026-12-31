# railshell design spec (v0.1)

This is the contract. Code, other agents and people follow it. If the code and
this file disagree, fix one of them in the same change.

## 1. The five zones

```
┌──────────────────────────── ① top bar ─────────────────────────────┐
│ ☰  brand        [ Ctrl+K command box ]     status pills  user   ⧉  │
├────┬────────────┬───────────────────────────┬─┬────────────────────┤
│ ②  │ ③ list     │ ④ main                    │▕│ ⑤ right panel       │
│rail│ grouped    │ the current page          │▕│ [tab][tab][＋]      │
│    │ items for  │ (same-origin iframe)      │▕│ terminal / file /   │
│icons│ the view  │ ⋮ section marks on left   │▕│ media / your kinds  │
└────┴────────────┴───────────────────────────┴─┴────────────────────┘
```

| Zone | Job | Must | Must not |
|---|---|---|---|
| ① top bar | Global controls | Toggle buttons for ③ and ⑤, command box, status pills, user | Hold page-specific actions |
| ② rail | Switch the **view** | Icons only, 36 px targets, `aria-label`, a dot when the view needs attention | Text labels; more than ~7 views |
| ③ list | Items of the current view | Groups with small caps headers; current item marked; long lists collapse old items ("Show N more") | Scroll horizontally |
| ④ main | The thing you read | Pages run inside a same-origin iframe and hide their own chrome (§5) | Own the app navigation |
| ⑤ right panel | Things you work on | Tabs, many at once, each tab a **kind** (§4); resizable; closable; dirty marker | Lose a tab when ④ navigates |

A **view** fills ③ (Apps, Terminals, Files, …). A **tab** lives in ⑤. Views
and tabs are the two extension points; everything else is fixed.

## 2. Behaviour

| Behaviour | Rule |
|---|---|
| Smooth hide | ③ and ⑤ collapse by animating `grid-template-columns` (260 ms, `cubic-bezier(.2,.8,.2,1)`); content fades out at the same time. No layout jump. |
| Keys | `Ctrl/Cmd+K` command box · `Ctrl/Cmd+B` toggle ③ · `Ctrl/Cmd+J` toggle ⑤ · `Ctrl/Cmd+S` save file tab. Keys also work while focus is inside ④. |
| Resize | Drag the 6 px splitter; ⑤ stays between 260 px and 75 % of the window. |
| Memory | Open/closed state, ⑤ width, current view, current page and open file tabs are kept per browser (localStorage). Nothing else. |
| Click the active rail icon | Toggles ③ (like the toggle button). |
| Section marks | If the page in ④ has ≥ 3 headings (`main h1, main h2, [data-rs-section]`), a tick column appears on its left edge. Hover shows previous/current/next heading and "Section n of m"; click scrolls there. |
| Unsaved work | A file tab with edits shows ●; closing it or leaving the page asks first. |
| Phone (≤ 760 px) | ② becomes a bottom bar; ③ slides in from the left and ⑤ from the bottom as drawers; ④ is full screen. |
| Reduced motion | All transitions off. |

## 3. Visual tokens

Theme with CSS custom properties on `.rs`. Never hard-code colors in a view or tab.

| Token | Use |
|---|---|
| `--rs-fg`, `--rs-bg`, `--rs-card`, `--rs-line`, `--rs-muted` | text, page, panels, borders, secondary text |
| `--rs-accent`, `--rs-accent-bg`, `--rs-hover` | selection, active rail icon, hover |
| `--rs-ok`, `--rs-warn`, `--rs-bad` | status dots, diff colors, dirty marker |
| `--rs-term` | terminal and media background |
| `--rs-rail`, `--rs-list`, `--rs-right` | track sizes (48 px, 232 px, 46 %) |
| `--rs-ease`, `--rs-dur` | motion |

Light and dark come from `prefers-color-scheme`. Icons are inline SVG
(`RailShell.icons`), 18 px, `currentColor`, 1.8 stroke.

## 4. Tab kinds

Built in: `term` (xterm.js + ttyd protocol), `file` (CodeMirror 6, falls back
to a textarea), `media` (image, video, audio, pdf).

The **file** tab has three modes and one save button:

| Mode | Shows |
|---|---|
| Edit | Syntax-highlighted editor |
| Preview | md (sanitized), html (sandboxed iframe, no scripts), json (pretty), else a note |
| Review | Line diff against the text at open time; "Revert all" |

Save sends the hash of the text it opened with. The server refuses (409) if the
file changed on disk since, and keeps the previous version as `FILE.bak`.

Add a kind:

```js
RailShell.registerTabKind("logs", {
  icon: RailShell.icons.file,
  key: o => o.service,                 // optional: same key = reuse the tab
  create(tab, ctx) { tab.label = tab.service; tab.el.textContent = "…"; },  // may return a Promise
  show(tab, ctx) {},                   // optional: tab became visible
  fit(tab, ctx) {},                    // optional: panel resized
  destroy(tab, ctx) {},                // optional: clean up sockets/timers
  restore: tab => ({service: tab.service}),   // optional: reopen after reload
});
shell.openTab("logs", {service: "api"});
```

Set `tab.dirty = true` and call `ctx.updateTab()` to show the ● marker.

## 5. Pages inside ④

A page shown in ④ must:

1. Be same-origin with the shell (otherwise open it in a new window: `embed: false`).
2. Hide its own header/nav when embedded. Either call `RailShell.embed()` or add:
   ```html
   <script>if (window.top !== window.self) document.documentElement.classList.add("rs-embed");</script>
   ```
   and mark the chrome with `data-rs-chrome`.
3. Send `Content-Security-Policy: frame-ancestors 'self'` (not `'none'`).
4. Use `h1`/`h2` inside `main`, or `data-rs-section`, so the section marks work.

## 6. Views

```js
RailShell.registerView("deploys", {
  icon: RailShell.icons.apps, title: "Deploys",
  enabled: ctx => true,                 // optional
  badge:   ctx => false,                // optional: dot on the rail icon
  render(listEl, ctx) { listEl.innerHTML = `<div class="rs-h">Deploys</div>…`; },
  click(event, ctx) { /* delegate clicks inside the list */ },
});
RailShell.mount(el, {views: ["apps", "deploys"], …});
```

Use the list classes `rs-h`, `rs-grp`, `rs-it` (+ `on`), `rs-st` (+ state), `rs-chip`.

## 7. Config

```js
RailShell.mount(element, {
  brand, user,                    // shown in ①
  apps:  [{name, group, what, href, embed}],
  hosts: [{id, name, group, state, terminal: bool, files: bool, home, url}],
  views: ["apps", "terminals", "files"],
  status: [{text, title}],        // pills in ①; update with shell.setStatus()
  files, terminal,                // adapters; default to PROTOCOL.md over HTTP / ttyd
  filesBase: "/api/fs", writeHeaders: {"X-Shell": "1"},
  commands: [{label, sub, run}],  // extra Ctrl+K entries
  storageKey, phoneWidth, sectionSelector,
  sound: true, soundVolume: 0.3,  // UI sounds; false turns them off for good
  sounds: {tabOpen: "blip", tabClose: "pop", saved: "chime", error: "pulse", bell: "ding", disconnect: "pop"},
});
```

Returns `{openTab, go, setStatus, setHosts, setApps, setList, setRight, sound, setMute}`.

### Sounds

Short Web Audio tones, no audio files: `chime`, `ding`, `blip`, `pop`, `pulse`.
The shell plays them on events: tab open/close, file saved, save failed, terminal bell (`\a`), terminal disconnect.
`cfg.sounds` maps each event to a sound name; map an event to `null` to keep it quiet.
Users mute with **Ctrl+K → sound off** (kept in localStorage). Restored tabs at load stay silent.
Call `shell.sound("saved")` or `RailShell.playSound("chime", 0.5)` from your own code.
