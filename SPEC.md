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
| Keys | `Ctrl/Cmd+K` command box · `Ctrl/Cmd+B` toggle ③ · `Ctrl/Cmd+J` toggle ⑤ · `Ctrl/Cmd+.` focus (hide ③ and ⑤, press again to restore) · `Ctrl/Cmd+S` save file tab. Keys also work while focus is inside ④. |
| Command box | Centered pill in ① ("Run a command"), opens with `Ctrl/Cmd+K`; matches apps, hosts, `sound on/off` and `cfg.commands`. The focus button sits to its right. |
| Resize | Drag the 6 px splitter; ⑤ stays between 260 px and 75 % of the window. Drag the right edge of ③ to set its width (180–480 px); double-click resets. |
| Dock | ⑤ can sit right (default), left or bottom: the ⋯ button on the tab bar, `Ctrl+K → dock left/right/bottom`, `cfg.dock` or `shell.setDock()`. Bottom docks under ④ only; its splitter drags height (120 px – 80 %). Phones ignore it. |
| Focus | `Ctrl/Cmd+.` or the focus button hides ③ and ⑤; the button lights up while on. Press either again (or `Ctrl+B`/`Ctrl+J`) to exit. |
| Notifications | Bell in ① with an unread count (99+). Card: search, mark all read, clear all, date sections (Today / This week / month), items with the same `group` stack with a count; click a stack to expand, click an item to open its `tab` or `href`. |
| Memory | Open/closed state, ③ and ⑤ width, current view, current page and open file tabs are kept per browser (localStorage). Nothing else. |
| Click the active rail icon | Toggles ③ (like the toggle button). |
| Section marks | If the page in ④ has ≥ 3 headings (`main h1, main h2, [data-rs-section]`), a tick column appears on its left edge. Hover widens the tick and shows previous/current/next heading as `#n title`, with "Section n of m" and an optional time (`data-rs-time` on the heading) in the footer; click scrolls there. |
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

Built in: `term` (xterm.js + ttyd protocol; in the "+" menu as Terminal), `file` (CodeMirror 6, falls back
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
  menu: {label: "Logs", group: "c-ops", order: 10,  // optional: entry in the "+" menu (or an array of entries)
         enabled: ctx => true,                       // optional: hide when not usable
         opts: ctx => ({service: "api"})},           // optional: options for create(); may be async; null cancels
});
shell.openTab("logs", {service: "api"});
```

The **"+" menu** on the tab bar lists every kind with `menu`, plus fixed
entries from `cfg.newTab: [{label, group, order, kind, opts}]`. Groups sort by
name and get a divider between them. Arrow keys move, Esc closes.
`examples/tab-kinds.js` has four ready kinds: Notes, Preview (sandboxed URL),
Logs (live stream with cleanup) and Timer.

Set `tab.dirty = true` and call `ctx.updateTab()` to show the ● marker.

## 4b. Extensions (opt-in)

Not loaded by default. Add the script, then enable it.

| File | Enable | Gives |
|---|---|---|
| `extensions/chat.js` | `RailShell.enableChat({place, agents, trust, maxFileMB, send, …})` before mount; with `place: "main"` (default) add `"chat"` to `views` | **Top level** (default): Chats view in ② (New chat + saved conversations), chat fills ④; `place: "tab"` puts it in the "+" menu. See the feature table below and the header comment in the file for the `send()` contract. |

Chat features (all mockable; the demo has a fake backend for each):

| Feature | Behaviour |
|---|---|
| Thinking | Animated dots + rotating "Tip:" while waiting; `onThink()` streams into a "Thinking" block that collapses to "Thought for Ns" when the answer starts |
| Tool steps | `onStep({id, title, detail, status})` makes a collapsible block with run / ok / fail; any number can be open at once |
| Trust level | Ask / Trust / YOLO chip. On Ask, `approve()` shows Approve / Reject on the step |
| Agents | `agents: [{id, name, send}]`: a strip with status (busy pulses, `+n` queued). Click to pick who gets the next message; each answer is labelled |
| Send ↔ Stop | The button is Stop while the selected agent works and the box is empty; typing turns it back into Send |
| Queue | A message sent while the agent works shows as "queued" (pulsing) and runs after the current one |
| Attachments | Clip button, drag and drop, or paste. Images show a thumbnail. Mock upload progress. Over `maxFileMB` (50) per file or per message is refused with a message |
| Paste | Long text (over 800 chars or 12 lines) becomes a `[Pasted text #n +L lines]` placeholder, expanded on send; over 100 000 chars becomes a `pasted-n.txt` file |
| Goal | Goal button opens "Set a goal": description, seconds between nudges, max cycles (0 = ∞), run first now. A bar shows cycle and countdown with Stop; the backend ends it with `o.goal.stop()` |

### Main views

④ shows an embedded page, or a **main view** an extension registers:
`RailShell.registerMain(id, {create(el, ctx, arg), show?, destroy?})`, opened with `ctx.go("rs:<id>/<arg>")`.
Main views stay alive while hidden (switching back keeps state); `ctx.closeMain(href)` destroys one.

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
  widgets: [{id, title, icon, every, load, pill, detail}],  // live pills with a detail card (see Widgets)
  dock: "right",                 // "right" | "left" | "bottom"; the user's choice is remembered
  notifications: {max: 200, persist: true}, onNotificationClick: (n, ctx) => false /* to handle it yourself */,
  newTab: [{label, group, order, kind, opts}],  // fixed entries in the "+" menu
  files, terminal,                // adapters; default to PROTOCOL.md over HTTP / ttyd
  filesBase: "/api/fs", writeHeaders: {"X-Shell": "1"},
  commands: [{label, sub, run}],  // extra Ctrl+K entries
  storageKey, phoneWidth, sectionSelector,
  sound: true, soundVolume: 0.3,  // UI sounds; false turns them off for good
  sounds: {tabOpen: "blip", tabClose: "pop", saved: "chime", error: "pulse", bell: "ding", disconnect: "pop"},
});
```

Returns `{openTab, go, setStatus, setHosts, setApps, setList, setRight, setWidgets, setDock, notify, notifications, sound, setMute}`.

### Widgets

Small live pills in ①, after the brand. Click one for a detail card; click outside to close.
What a widget shows is up to the app: box metrics for a host, quota and abilities for a remote agent, a queue length, a bill.
A widget returns **data only**; the shell draws it with tokens and escapes every string, so no widget can inject HTML.

```js
widgets: [{
  id: "perf", title: "System metrics", icon: RailShell.icons.pulse, every: 3000,   // ms between load() calls
  load:   async ctx => fetch("/api/metrics").then(r => r.json()),                  // throw = pill shows "—"
  pill:   d => [{label: "CPU", value: d.cpu + "%", level: "ok|warn|bad"}],       // 1–3 short items
  detail: d => ({title, rows: [{label, value, pct /*0..100, draws a bar*/, level}], foot}),
}]
```

Replace the set at run time with `shell.setWidgets([...])`. Widgets hide on phones. `examples/static-demo` has a hardware widget and a remote-agent widget.

### Notifications

```js
const id = shell.notify({
  title: "Terminal closed", body: "box1 ended after 12 hours.",   // plain text
  group: "term",            // same group = one stacked card with a count
  icon: "term",             // a name from RailShell.icons
  level: "warn",            // ok | warn | bad | info (icon color)
  time: Date.now(),         // optional
  tab: {kind: "term", opts: {host: "box1"}},   // or href: "/page" — what a click opens
});
shell.notifications.list(); shell.notifications.markRead(); shell.notifications.clear(); shell.notifications.remove(idOrGroup);
```

Kept in localStorage (last 200) unless `notifications.persist` is false. A new unread one plays the `notify` sound.

### Sounds

Short Web Audio tones, no audio files: `chime`, `ding`, `blip`, `pop`, `pulse`.
The shell plays them on events: tab open/close, file saved, save failed, terminal bell (`\a`), terminal disconnect.
`cfg.sounds` maps each event to a sound name; map an event to `null` to keep it quiet.
Users mute with **Ctrl+K → sound off** (kept in localStorage). Restored tabs at load stay silent.
Call `shell.sound("saved")` or `RailShell.playSound("chime", 0.5)` from your own code.
