# railshell server protocol (v0.1)

The browser only talks to **your shell server**. The shell server talks to each
host. Every route below requires an authenticated user; terminal and file
routes require an admin. See SECURITY.md.

```
browser ──HTTPS/WSS──▶ shell server ──▶ host: ttyd (terminal)
                             │      └──▶ host: fsapi (files)
                             └── authenticates the user on every request
```

## Shell server → browser

### `GET /api/shell`
```json
{"user": "alice", "admin": true,
 "apps":  [{"name": "Dashboard", "group": "Main", "what": "…", "href": "/dashboard", "embed": true}],
 "hosts": [{"id": "box1", "name": "box1 · build", "group": "region-a", "state": "running",
            "terminal": true, "files": true, "home": "/home/dev", "url": ""}]}
```
Non-admins get `"hosts": []`.

### `WS /ws/term/{host}` (subprotocol `tty`)
A byte pipe to ttyd on that host. Frames, both directions, first byte is the command:

| Direction | First byte | Rest |
|---|---|---|
| browser → | first frame | JSON `{"AuthToken":"","columns":80,"rows":24}` |
| browser → | `0` | keystrokes |
| browser → | `1` | JSON `{"columns":c,"rows":r}` (resize) |
| ← server | `0` | terminal output |
| ← server | `1` | window title |

Close code `4403` = not allowed.

### Files: `/api/fs/{host}/{op}`

| Request | Response |
|---|---|
| `GET list?path=DIR` | `{"path","parent"\|null,"entries":[{"name","dir","size","mtime"}]}` |
| `GET read?path=FILE` | `{"path","sha","size","text"}`; 413 over 2 MB; 415 not UTF-8 |
| `GET raw?path=FILE` | bytes, only image/video/audio/pdf; served with `CSP: sandbox` |
| `POST write` `{"path","text","base_sha"}` | `{"path","sha","size"}`; **409** if the file changed since `base_sha` |

`POST write` must carry `Origin: <your origin>` and `X-Shell: 1`, so a
cross-site form cannot write. Errors are `{"error": "…"}` with 400/403/404/405/409/413/415.

## Shell server → host

* **ttyd** on the host, bound to loopback or a private address: `ttyd -i 127.0.0.1 -p 7681 -W login -f <user>`.
* **fsapi** (`server/fsapi.py`) speaks the same `list/read/raw/write` under `/fs-api/`.
  It needs either `FSAPI_TOKEN_FILE` (Bearer token, any of the lines in the file)
  or a loopback bind behind a reverse proxy that authenticates first.
  It refuses to start on a non-loopback address without a token.
* Rotate host credentials on the host, publish them to your secret store, and
  let the shell server only *read* them. Keep the previous token valid during rotation.
