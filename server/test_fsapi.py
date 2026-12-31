"""fsapi: token gate, root confinement, deny list, write with .bak and conflict check."""
import importlib.util
import json
import os
import threading
import urllib.error
import urllib.request

import pytest

HERE = os.path.dirname(__file__)


@pytest.fixture()
def srv(tmp_path, monkeypatch):
    root = tmp_path / "home"
    (root / ".ssh").mkdir(parents=True)
    (root / ".ssh" / "id").write_text("secret")
    (root / "a.txt").write_text("hello\n")
    (tmp_path / "outside.txt").write_text("no")
    tok = tmp_path / "token"
    tok.write_text("a" * 64 + "\n")
    monkeypatch.setenv("FSAPI_BIND", "127.0.0.1")
    monkeypatch.setenv("FSAPI_PORT", "0")
    monkeypatch.setenv("FSAPI_ROOTS", str(root))
    monkeypatch.setenv("FSAPI_TOKEN_FILE", str(tok))
    spec = importlib.util.spec_from_file_location("fsapi", os.path.join(HERE, "fsapi.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    s = m.ThreadingHTTPServer(("127.0.0.1", 0), m.H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{s.server_address[1]}/fs-api", root, tmp_path
    s.shutdown()


def call(url, token="a" * 64, data=None):
    req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Authorization": f"Bearer {token}"} if token else {})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def test_token_required(srv):
    base, root, _ = srv
    assert call(f"{base}/health", token="")[0] == 401
    assert call(f"{base}/health", token="b" * 64)[0] == 401
    assert call(f"{base}/health")[0] == 200


def test_confinement(srv):
    base, root, tmp = srv
    assert call(f"{base}/read?path={tmp}/outside.txt")[0] == 403
    assert call(f"{base}/read?path={root}/../outside.txt")[0] == 403
    assert call(f"{base}/list?path={root}/.ssh")[0] == 403
    assert call(f"{base}/read?path={root}/.ssh/id")[0] == 403
    os.symlink(tmp / "outside.txt", root / "link.txt")
    assert call(f"{base}/read?path={root}/link.txt")[0] == 403


def test_read_write_bak_conflict(srv):
    base, root, _ = srv
    code, j = call(f"{base}/read?path={root}/a.txt")
    assert code == 200 and j["text"] == "hello\n"
    code, w = call(f"{base}/write", data={"path": f"{root}/a.txt", "text": "bye\n", "base_sha": j["sha"]})
    assert code == 200
    assert (root / "a.txt").read_text() == "bye\n" and (root / "a.txt.bak").read_text() == "hello\n"
    # stale base -> 409, file untouched
    code, _ = call(f"{base}/write", data={"path": f"{root}/a.txt", "text": "x", "base_sha": j["sha"]})
    assert code == 409 and (root / "a.txt").read_text() == "bye\n"
    names = [e["name"] for e in call(f"{base}/list?path={root}")[1]["entries"]]
    assert "a.txt" in names and not any(n.startswith(".fsapi-") for n in names)
