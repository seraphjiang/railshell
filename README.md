# railshell

A five-zone app shell for internal tools: **top bar · icon rail · list · main page · tabbed right panel**.
Terminals, file editing (edit / preview / review) and your own panels open as tabs next to the page you are reading.
Plain JS and CSS, no framework.

**Live demo:** [seraphjiang.github.io/railshell](https://seraphjiang.github.io/railshell/)

![railshell in dark mode](docs/img/shell-dark.png)

| | |
|---|---|
| ![light](docs/img/shell-light.png) | ![phone](docs/img/shell-phone.png) |

## Try it (no server)

```bash
python3 -m http.server 8000 --bind 127.0.0.1
# open http://127.0.0.1:8000/examples/static-demo/
```

The demo uses mock adapters: an in-memory file system and a fake shell.

## Use it

```html
<link rel="stylesheet" href="vendor/xterm.css">
<link rel="stylesheet" href="src/railshell.css">
<div id="app" style="height:100vh"></div>
<script src="vendor/xterm.js"></script>
<script src="vendor/addon-fit.js"></script>
<script src="vendor/editor.js"></script>   <!-- optional: CodeMirror; textarea without it -->
<script src="src/railshell.js"></script>
<script>
  fetch("/api/shell").then(r => r.json()).then(j =>
    RailShell.mount(document.getElementById("app"), {brand: "my tools", user: j.user, apps: j.apps, hosts: j.hosts}));
</script>
```

Your server implements [PROTOCOL.md](PROTOCOL.md); `server/example_fastapi.py` is a starting point and
`server/fsapi.py` is the host-side file API. Wire real authentication first: see [SECURITY.md](SECURITY.md).

## Docs

| File | For |
|---|---|
| [SPEC.md](SPEC.md) | The design contract: zones, behaviour, tokens, extension API |
| [PROTOCOL.md](PROTOCOL.md) | Server routes, ttyd frames, file API |
| [SECURITY.md](SECURITY.md) | What you must do before exposing it |
| [AGENTS.md](AGENTS.md) | Rules and recipes for AI agents and contributors |
| [docs/tutorial/railshell-tutorial.html](docs/tutorial/railshell-tutorial.html) | Illustrated walkthrough (made with [Archify](https://github.com/tt-a1i/archify)) |
| [docs/mockups/](docs/mockups/) | The design mockups the spec came from |

## Keys

`Ctrl/Cmd+K` command · `Ctrl/Cmd+B` list · `Ctrl/Cmd+J` right panel · `Ctrl/Cmd+S` save file tab

## Tests

```bash
node --check src/railshell.js
python -m pytest -q server/test_fsapi.py
npm install && node tools/smoke.mjs      # headless Chromium end-to-end on the demo
```

## License

MIT. Bundled third-party code: see `vendor/THIRD_PARTY_NOTICES.txt` and `vendor/LICENSE.xterm`.
