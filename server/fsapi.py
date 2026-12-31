#!/usr/bin/env python3
# VERSION: 0.1.0
"""fsapi: the file API behind railshell file tabs (PROTOCOL.md). Stdlib only.

  GET  /fs-api/list?path=DIR    -> {"path", "entries": [{name, dir, size, mtime}]}
  GET  /fs-api/read?path=FILE   -> {"path", "sha", "size", "text"}  (UTF-8, <= 2 MB)
  GET  /fs-api/raw?path=FILE    -> bytes, images/video/pdf only (<= 100 MB)
  POST /fs-api/write {"path","text","base_sha"} -> {"path","sha"}; 409 if the
       file changed since base_sha. The old file is kept as FILE.bak.

Every path must resolve (symlinks followed) inside one of FSAPI_ROOTS and must
not touch a denied name (.ssh, .aws, secrets, ...). Runs as an ordinary user,
so it can only read/write what that user can.

Auth: if FSAPI_TOKEN_FILE is set, every request needs "Authorization: Bearer
<token>" matching a line of that file (the shell server reaches it over a
private network). If unset, it binds to loopback only and a reverse proxy in
front must authenticate every request.
"""
import hashlib
import hmac
import json
import mimetypes
import os
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BIND = os.environ.get("FSAPI_BIND", "127.0.0.1")
PORT = int(os.environ.get("FSAPI_PORT", "8301"))
ROOTS = [os.path.realpath(r) for r in os.environ.get("FSAPI_ROOTS", os.path.expanduser("~")).split(":") if r]
TOKEN_FILE = os.environ.get("FSAPI_TOKEN_FILE", "")
DENY = {".ssh", ".aws", ".gnupg", ".docker", ".kube", ".netrc", "secrets", ".git-credentials", ".config/gh"}
MAX_TEXT = 2 * 1024 * 1024
MAX_RAW = 100 * 1024 * 1024
RAW_TYPES = ("image/", "video/", "audio/", "application/pdf")

if not TOKEN_FILE and BIND not in ("127.0.0.1", "::1"):
    raise SystemExit("fsapi: refusing a non-loopback bind without FSAPI_TOKEN_FILE")


class Bad(Exception):
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code = code


def safe(path: str) -> str:
    if not path or "\x00" in path:
        raise Bad(400, "path required")
    p = os.path.realpath(os.path.expanduser(path))
    if not any(p == r or p.startswith(r + os.sep) for r in ROOTS):
        raise Bad(403, "outside allowed folders")
    parts = p.split(os.sep)
    for i, part in enumerate(parts):
        if part in DENY or "/".join(parts[i:i + 2]) in DENY:
            raise Bad(403, "denied path")
    return p


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def tokens() -> list:
    try:
        with open(TOKEN_FILE) as f:
            return [t.strip() for t in f if len(t.strip()) >= 32]
    except OSError:
        return []


class H(BaseHTTPRequestHandler):
    server_version = "fsapi"
    sys_version = ""

    def log_message(self, fmt, *args):  # one short line per request, no bodies
        print(f"{self.command} {urlparse(self.path).path} -> {args[1] if len(args) > 1 else ''}", flush=True)

    def _authed(self) -> bool:
        if not TOKEN_FILE:
            return True
        got = self.headers.get("Authorization", "")
        got = got[7:] if got.startswith("Bearer ") else ""
        return bool(got) and any(hmac.compare_digest(got, t) for t in tokens())

    def _json(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)

    def _route(self, method):
        if not self._authed():
            return self._json(401, {"error": "unauthorized"})
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        op = u.path.rstrip("/").rsplit("/", 1)[-1]
        try:
            if method == "GET" and op == "list":
                return self._list(safe(q.get("path", ROOTS[0])))
            if method == "GET" and op == "read":
                return self._read(safe(q.get("path", "")))
            if method == "GET" and op == "raw":
                return self._raw(safe(q.get("path", "")))
            if method == "POST" and op == "write":
                n = int(self.headers.get("Content-Length") or 0)
                if n > MAX_TEXT + 65536:
                    raise Bad(413, "too large")
                body = json.loads(self.rfile.read(n) or b"{}")
                return self._write(safe(body.get("path", "")), body.get("text"), body.get("base_sha"))
            if op == "health":
                return self._json(200, {"ok": True, "roots": ROOTS})
            raise Bad(404, "not found")
        except Bad as e:
            return self._json(e.code, {"error": str(e)})
        except (ValueError, json.JSONDecodeError):
            return self._json(400, {"error": "bad request"})
        except PermissionError:
            return self._json(403, {"error": "permission denied"})
        except FileNotFoundError:
            return self._json(404, {"error": "not found"})
        except IsADirectoryError:
            return self._json(400, {"error": "is a folder"})

    def do_GET(self):
        self._route("GET")

    def do_POST(self):
        self._route("POST")

    def _list(self, p):
        out = []
        with os.scandir(p) as it:
            for e in it:
                try:
                    st = e.stat()
                    out.append({"name": e.name, "dir": e.is_dir(), "size": st.st_size, "mtime": int(st.st_mtime)})
                except OSError:
                    continue
        out.sort(key=lambda x: (not x["dir"], x["name"].lower()))
        parent = os.path.dirname(p)
        can_up = any(parent == r or parent.startswith(r + os.sep) for r in ROOTS) and p not in ROOTS
        return self._json(200, {"path": p, "parent": parent if can_up else None, "roots": ROOTS, "entries": out[:2000]})

    def _read(self, p):
        if os.path.getsize(p) > MAX_TEXT:
            raise Bad(413, "file over 2 MB")
        with open(p, "rb") as f:
            b = f.read()
        try:
            text = b.decode("utf-8")
        except UnicodeDecodeError:
            raise Bad(415, "not a text file")
        return self._json(200, {"path": p, "sha": sha(b), "size": len(b), "text": text})

    def _raw(self, p):
        ctype = mimetypes.guess_type(p)[0] or ""
        if not ctype.startswith(RAW_TYPES):
            raise Bad(415, "no preview for this type")
        size = os.path.getsize(p)
        if size > MAX_RAW:
            raise Bad(413, "file too large")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "sandbox; default-src 'none'")
        self.end_headers()
        with open(p, "rb") as f:
            while chunk := f.read(1 << 20):
                self.wfile.write(chunk)

    def _write(self, p, text, base_sha):
        if not isinstance(text, str):
            raise Bad(400, "text required")
        data = text.encode("utf-8")
        if len(data) > MAX_TEXT:
            raise Bad(413, "file over 2 MB")
        mode = None
        if os.path.exists(p):
            with open(p, "rb") as f:
                old = f.read()
            if base_sha and sha(old) != base_sha:
                raise Bad(409, "file changed on disk since you opened it")
            mode = os.stat(p).st_mode & 0o7777
            with open(p + ".bak", "wb") as f:
                f.write(old)
        elif not os.path.isdir(os.path.dirname(p)):
            raise Bad(400, "folder does not exist")
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(p), prefix=".fsapi-")
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(data)
            if mode is not None:
                os.chmod(tmp, mode)
            os.replace(tmp, p)
        except BaseException:
            if os.path.exists(tmp):
                os.unlink(tmp)
            raise
        print(f"write {p} {len(data)}B", flush=True)
        return self._json(200, {"path": p, "sha": sha(data), "size": len(data)})


if __name__ == "__main__":
    print(f"fsapi on {BIND}:{PORT} roots={ROOTS} token={'on' if TOKEN_FILE else 'off'}", flush=True)
    ThreadingHTTPServer((BIND, PORT), H).serve_forever()
