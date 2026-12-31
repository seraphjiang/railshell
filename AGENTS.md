# AGENTS.md — how to work on railshell (for AI agents and people)

Read `SPEC.md` first. It is the contract. `PROTOCOL.md` is the server side,
`SECURITY.md` is not optional.

## Golden rules

1. **Five zones, two extension points.** New features are a **view** (fills the
   list) or a **tab kind** (lives in the right panel). Do not add a sixth zone,
   a second sidebar, modal dialogs for work, or page-level navigation inside ④.
2. **No framework, no build for the core.** `src/railshell.js` and
   `src/railshell.css` stay plain files. Only `vendor/editor.js` is built
   (`npm run build:editor`).
3. **Tokens only.** Colors and sizes come from `--rs-*`. No hex values in views/tabs.
4. **Icons** are inline SVG from `RailShell.icons` (or the same style:
   24-unit viewBox, 1.8 stroke, `currentColor`). No emoji in the chrome.
5. **Smooth means grid tracks.** Hide/show by toggling `.nolist` / `.noright`;
   never `display:none` a panel, never animate `width` on children.
6. **Every tab cleans up.** `destroy()` closes sockets, timers and editors.
7. **Server changes keep the auth gates** in SECURITY.md. A new route without an
   auth check is a bug, even "for now".
8. **Update SPEC.md in the same change** when behavior, config or an API changes.

## Recipes

### Add an app to the Apps view
Add `{name, group, what, href, embed}` to the `apps` your server returns.
`embed: true` only if the page is same-origin and follows SPEC §5.

### Add a view
```js
RailShell.registerView("alerts", {
  icon: RailShell.icons.apps, title: "Alerts",
  badge: ctx => ctx.cfg.alerts?.length > 0,
  render(el, ctx) {
    el.innerHTML = `<div class="rs-h">Alerts</div>` + (ctx.cfg.alerts || [])
      .map((a, i) => `<div class="rs-it" data-i="${i}"><div class="t">${ctx.esc(a.title)}<small>${ctx.esc(a.when)}</small></div></div>`).join("");
  },
  click(e, ctx) { const it = e.target.closest("[data-i]"); if (it) ctx.go(ctx.cfg.alerts[+it.dataset.i].href); },
});
```
Then add `"alerts"` to `views` in the mount config. Always escape with `ctx.esc`.

### Add a tab kind
See SPEC §4. Keep `create` async-safe (it may return a Promise; throwing closes the tab and shows the error).

### Make an existing page embeddable
Add the one-line embed script, mark header/footer with `data-rs-chrome`,
send `frame-ancestors 'self'`, keep headings in `main`.

## Before you finish

```bash
node --check src/railshell.js
python -m pytest -q server/test_fsapi.py
node tools/smoke.mjs        # headless Chromium: rail, terminal, edit/preview/review, Ctrl+S, hide, phone
```
All must pass. Look at `docs/img/shell-*.png` after UI changes.
