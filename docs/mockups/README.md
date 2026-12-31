# Mockups

The design went through three rounds. Each round was a clickable HTML mockup;
the final one became the real library, so the live mockup is now
`examples/static-demo/` (same layout, real code, mock data).

| Round | What it added | Kept in SPEC.md as |
|---|---|---|
| v1 | Five zones: top bar, icon rail, grouped list, main, inspector with tabs; phone layout | §1, §2 phone row |
| v2 | Terminals view (hosts by region, state dot, open in place); Apps view listing every app | built-in views `terminals`, `apps` |
| v3 | Many tabs in the right panel; terminal tabs; file tabs with Edit / Preview / Review | §4 tab kinds |
| review notes | Panels must hide smoothly; section marks on long pages (like a chat turn rail) | §2 smooth hide, section marks |

`zones.svg` is the one-picture summary of v1.

## Clickable mockups (open in a browser, no server)

| File | Try |
|---|---|
| [v1-zones.html](v1-zones.html) | Rail icons switch apps, list items switch the page, right tabs switch; "Phone" shows the small screen |
| [v2-terminals-apps.html](v2-terminals-apps.html) | Hosts by region with state dots, "Log in here" turns the main area into a terminal; Apps view with categories |
| [v3-tabs.html](v3-tabs.html) | Many terminal tabs, ＋ for another, file tabs with Edit / Preview / Review, × to close |

`node tools/mockups.mjs` clicks through all three in headless Chromium and fails on any page error.
