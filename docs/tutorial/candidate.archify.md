# How does railshell work, and how do I extend it? {#railshell-tutorial}

railshell is **one fixed layout with two extension points**: a *view* fills the list, a *tab kind* lives in the right panel. Everything else stays the same in every app.

- Five zones: top bar, icon rail, list, main page, tabbed right panel.[](source:spec)
- Pages you already have run in the main zone as same-origin iframes and hide their own header.
- Terminals and files go through your shell server, which checks the user on every request.[](source:security)
- Panels hide by animating the grid tracks, so nothing jumps.

@answer scope="railshell v0.1 · plain JS + CSS · any backend that speaks PROTOCOL.md"
@meta locale=en
@source spec title="SPEC.md — design contract" url=https://example.com/railshell/SPEC.md
@source protocol title="PROTOCOL.md — server protocol" url=https://example.com/railshell/PROTOCOL.md
@source security title="SECURITY.md — security model" url=https://example.com/railshell/SECURITY.md
@source ttyd title="ttyd — share a terminal over the web" url=https://github.com/tsl0922/ttyd

## What are the five zones? {#zones}

@architecture id=zone-map title="Zones and who fills them"
| role frontend | Shell zone |
| role backend | Your code |
| top | ① Top bar | frontend |
| rail | ② Icon rail | frontend |
| list | ③ List | frontend |
| main | ④ Main page | frontend |
| right | ⑤ Right panel | frontend |
| views | Views | backend |
| pages | Your pages | backend |
| kinds | Tab kinds | backend |
| rail > list | picks view | |
| views > list | render | emphasis |
| list > main | open page | |
| pages > main | iframe | emphasis |
| list > right | open tab | |
| kinds > right | create | emphasis |
| top > right | Ctrl+J | dashed |

@steps id=zone-steps
| s1 | ① Top bar | Command box (`Ctrl+K`), status pills, and the two toggles. Nothing page-specific. | zone-map | top |
| s2 | ② Icon rail | One icon per view. Click the active icon again to hide the list. | zone-map | rail |
| s3 | ③ List | Grouped items of the current view. You write a view to fill it. | zone-map | list |
| s4 | ④ Main page | Your existing page in a same-origin iframe, with section marks on its left edge. | zone-map | main |
| s5 | ⑤ Right panel | Many tabs at once: terminal, file, media, or your own kind. | zone-map | right |

## What happens when I open a terminal tab? {#terminal}

@sequence id=term-flow title="Terminal tab"
| actor browser | Browser | frontend |
| actor server | Shell server | security |
| actor ttyd | ttyd on host | backend |
| browser | server | WS /ws/term/box1 | security |
| server | ttyd | WS (private network) |
| browser | server | 0 + keystrokes |
| server | ttyd | same bytes |
| ttyd | browser | 0 + output | return |

@steps id=term-steps
| t1 | Browser | Opens a WebSocket to the shell server, never to the host. | term-flow | browser |
| t2 | Shell server | Checks the user and the admin list on the upgrade. Not allowed closes with code 4403. | term-flow | server |
| t3 | ttyd on host | Reachable only from the shell server. The server pipes bytes both ways. | term-flow | ttyd |

## How does save stay safe? {#save}

@sequence id=save-flow title="Edit, review, save"
| actor tab | File tab | frontend |
| actor server | Shell server | security |
| actor fsapi | fsapi on host | backend |
| tab | server | GET read?path=README.md |
| server | fsapi | Bearer token |
| fsapi | tab | text + sha | return |
| phase | after edit · preview · review |
| tab | server | POST write (Origin + X-Shell) | emphasis |
| server | fsapi | write with base_sha |
| fsapi | tab | new sha, old copy in .bak | return |

| Case | What happens |
| --- | --- |
| File changed on disk since you opened it | Save refused {good:409} |
| Path outside the allowed folders, or `.ssh` | Refused {good:403} |
| Cross-site form tries to write | No `X-Shell` header {good:400} |
| HTML preview with a script | Sandboxed iframe {good:No scripts} |

## How do I add my own view or tab? {#extend}

@workflow id=extend-flow title="Extend without touching the core"
| lane decide | Decide |
| lane build | Build |
| lane check | Check |
| need | New feature | external | decide |
| where | List or panel? | backend | decide |
| view | registerView | backend | build |
| kind | registerTabKind | backend | build |
| smoke | Run smoke test | backend | check |
| need > where | |
| where > view | list |
| where > kind | panel |
| view > smoke | | emphasis |
| kind > smoke | | emphasis |

```js title="A view and a tab kind in 15 lines"
RailShell.registerView("alerts", {
  icon: RailShell.icons.apps, title: "Alerts",
  render(el, ctx) { el.innerHTML = `<div class="rs-h">Alerts</div>` +
    ctx.cfg.alerts.map((a, i) => `<div class="rs-it" data-i="${i}"><div class="t">${ctx.esc(a.title)}</div></div>`).join(""); },
  click(e, ctx) { const it = e.target.closest("[data-i]"); if (it) ctx.openTab("logs", {service: ctx.cfg.alerts[+it.dataset.i].service}); },
});
RailShell.registerTabKind("logs", {
  icon: RailShell.icons.file, key: o => o.service,
  create(tab) { tab.label = tab.service; tab.el.textContent = "streaming…"; },
  destroy(tab) { /* close your socket */ },
});
RailShell.mount(document.getElementById("app"), {views: ["apps", "alerts"], alerts: [{title: "api 5xx", service: "api"}]});
```

## Checklist before you ship {#ship}

- [ ] `current_user()` verifies a real credential; the fail-closed stub is gone
- [ ] ttyd and fsapi listen only on loopback or a private address
- [ ] Only admins get `hosts`, terminals and files
- [ ] Embedded pages send `frame-ancestors 'self'` and hide their chrome
- [ ] `node tools/smoke.mjs` passes and the screenshots look right
