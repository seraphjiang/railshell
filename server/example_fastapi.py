"""Minimal railshell server (FastAPI). Implements PROTOCOL.md:

  GET  /                        the shell page (examples/fastapi-shell.html)
  GET  /api/shell               apps + hosts for this user
  WS   /ws/term/{host}          pipe to ttyd on that host (admins only)
  GET  /api/fs/{host}/{op}      list | read | raw  -> fsapi on that host (admins only)
  POST /api/fs/{host}/write     write              -> fsapi (admins, same Origin + X-Shell header)

AUTHENTICATION IS YOURS TO WIRE. `current_user()` below is a fail-closed stub:
it rejects every request until you replace it with a real verifier (for
example: verify the signed identity header your authenticating reverse proxy
adds, or your OIDC session). It never trusts a header just because it exists.
For local testing only, RAILSHELL_AUTH_TEST_BYPASS=<username> makes every
request that user; never set it on anything reachable by others.

Run locally (loopback only):
  pip install fastapi uvicorn httpx websockets
  RAILSHELL_AUTH_TEST_BYPASS=alice uvicorn example_fastapi:app --host 127.0.0.1 --port 8080
"""
from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path

import httpx
import websockets
from fastapi import FastAPI, Request, WebSocket
from fastapi.responses import FileResponse, JSONResponse, Response

ROOT = Path(__file__).resolve().parent.parent
ORIGIN = os.environ.get("RAILSHELL_ORIGIN", "http://127.0.0.1:8080")  # your public origin, e.g. https://shell.example.com
ADMINS = {a for a in os.environ.get("RAILSHELL_ADMINS", "alice").split(",") if a}
CONFIG = json.loads(Path(os.environ.get("RAILSHELL_CONFIG", ROOT / "examples" / "hosts.example.json")).read_text())
HOSTS = {h["id"]: h for h in CONFIG["hosts"]}
VENDOR = {"xterm.js", "xterm.css", "addon-fit.js", "editor.js"}
SRC = {"railshell.js", "railshell.css"}


def current_user(conn) -> str | None:
    """Return the verified username for this request/WebSocket, or None.

    REPLACE THIS. Fail-closed by default."""
    bypass = os.environ.get("RAILSHELL_AUTH_TEST_BYPASS", "")
    if bypass:
        return bypass
    return None


def secret(name: str) -> str:
    """Per-host credential (fsapi token, terminal key). Read from your secret
    store; env vars here only to keep the example short."""
    return os.environ.get(name, "")


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
CSP = ("default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' "
       + ORIGIN.replace("http", "ws", 1) + "; frame-src 'self'; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'")


@app.get("/")
def shell(req: Request):
    if not current_user(req):
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    return FileResponse(ROOT / "examples" / "fastapi-shell.html", headers={"Content-Security-Policy": CSP, "Cache-Control": "no-store"})


@app.get("/static/{kind}/{name}")
def static(req: Request, kind: str, name: str):
    if not current_user(req):
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    allowed = VENDOR if kind == "vendor" else SRC if kind == "src" else set()
    if name not in allowed:
        return JSONResponse({"error": "not found"}, status_code=404)
    return FileResponse(ROOT / kind / name)


@app.get("/api/shell")
def api_shell(req: Request):
    user = current_user(req)
    if not user:
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    admin = user in ADMINS
    return {"user": user, "admin": admin, "apps": CONFIG["apps"],
            "hosts": [{k: h[k] for k in ("id", "name", "group", "home") if k in h} | {"terminal": bool(h.get("ttyd")), "files": bool(h.get("fsapi")), "state": "unknown"}
                      for h in HOSTS.values()] if admin else []}


@app.api_route("/api/fs/{host_id}/{op}", methods=["GET", "POST"])
async def fs(req: Request, host_id: str, op: str):
    user = current_user(req)
    h = HOSTS.get(host_id)
    if not user or user not in ADMINS:
        return JSONResponse({"error": "admins only"}, status_code=403)
    if not h or not h.get("fsapi") or op not in ("list", "read", "raw", "write"):
        return JSONResponse({"error": "not found"}, status_code=404)
    if (req.method == "POST") != (op == "write"):
        return JSONResponse({"error": "bad method"}, status_code=405)
    if req.method == "POST" and (req.headers.get("origin") != ORIGIN or req.headers.get("x-shell") != "1"):
        return JSONResponse({"error": "bad origin"}, status_code=400)
    hdrs = {"Authorization": f"Bearer {secret(h['fsapi_token_env'])}"}
    async with httpx.AsyncClient(timeout=30) as c:
        if op == "write":
            r = await c.post(f"{h['fsapi']}/write", content=await req.body(), headers={**hdrs, "Content-Type": "application/json"})
        else:
            r = await c.get(f"{h['fsapi']}/{op}", params={"path": req.query_params.get("path", "")}, headers=hdrs)
    if op == "raw" and r.status_code == 200:
        return Response(r.content, media_type=r.headers.get("content-type"),
                        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'"})
    try:
        return JSONResponse(r.json(), status_code=r.status_code)
    except ValueError:
        return JSONResponse({"error": f"upstream {r.status_code}"}, status_code=502)


@app.websocket("/ws/term/{host_id}")
async def term(ws: WebSocket, host_id: str):
    user = current_user(ws)
    h = HOSTS.get(host_id)
    if not user or user not in ADMINS or not h or not h.get("ttyd"):
        await ws.close(code=4403)
        return
    extra = {"Authorization": f"Bearer {secret(h['ttyd_key_env'])}"} if h.get("ttyd_key_env") else {}
    try:
        up = await websockets.connect(h["ttyd"], subprotocols=["tty"], max_size=None, extra_headers=extra, open_timeout=10)
    except Exception:
        await ws.close(code=1011)
        return
    await ws.accept(subprotocol="tty")

    async def a():
        while True:
            m = await ws.receive()
            if m["type"] == "websocket.disconnect":
                return
            await up.send(m["bytes"] if m.get("bytes") is not None else m.get("text", ""))

    async def b():
        async for m in up:
            await (ws.send_bytes(m) if isinstance(m, bytes) else ws.send_text(m))

    tasks = [asyncio.create_task(a()), asyncio.create_task(b())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for t in tasks:
            t.cancel()
        await up.close()
