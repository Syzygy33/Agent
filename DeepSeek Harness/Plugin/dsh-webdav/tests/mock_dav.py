# -*- coding: utf-8 -*-
"""Local mock WebDAV server for dsh-webdav-sync tests. Supports PROPFIND (Depth 1), GET, PUT, MKCOL, DELETE.
Basic auth is enforced. A pre-seeded folder tree is required; PUT only writes inside existing collections."""
import base64
import json
import os
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class State:
    def __init__(self, root):
        self.root = root  # dict: path -> bytes (collections end with '/', value None)
        self.lock = threading.Lock()
        self.requests = []  # (method, path, status)
        self.fail_next = {}  # method -> status code to force once
        self.last_body = b""


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "MockDAV/1.0"

    def log_message(self, *args):
        pass

    # -- helpers ---------------------------------------------------------
    def _path(self):
        parsed = urllib.parse.urlsplit(self.path)
        return urllib.parse.unquote(parsed.path)

    def _drain(self):
        """Read any request body into state.last_body. PROPFIND/PUT/MKCOL may carry one;
        leaving it unread would desynchronise the keep-alive connection for the next request."""
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            data = self.rfile.read(length)
        elif (self.headers.get("Transfer-Encoding") or "").lower() == "chunked":
            chunks = []
            while True:
                line = self.rfile.readline().strip()
                size = int(line.split(b";")[0] or b"0", 16)
                if size == 0:
                    self.rfile.readline()
                    break
                chunks.append(self.rfile.read(size))
                self.rfile.readline()
            data = b"".join(chunks)
        else:
            data = b""
        self.server.state.last_body = data

    def _send(self, status, body=b"", headers=None, content_type="application/xml; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _auth_ok(self):
        expected = "Basic " + base64.b64encode(f"{self.server.username}:{self.server.password}".encode()).decode()
        return self.headers.get("Authorization") == expected

    def _guard(self):
        self._drain()
        st = self.server.state
        with st.lock:
            forced = st.fail_next.pop(self.command, None)
            st.requests.append((self.command, self._path(), forced or "?"))
        if forced:
            self._send(forced, b"forced failure", content_type="text/plain")
            return False
        if not self._auth_ok():
            self._send(401, b"unauthorized", headers={"WWW-Authenticate": 'Basic realm="mock"'}, content_type="text/plain")
            return False
        return True

    # -- verbs -----------------------------------------------------------
    def do_PROPFIND(self):
        if not self._guard():
            return
        path = self._path()
        depth = self.headers.get("Depth", "1")
        st = self.server.state
        with st.lock:
            if path not in st.root or not path.endswith("/"):
                self._send(404, b"not found", content_type="text/plain")
                return
            entries = [(path, True)]
            if depth != "0":
                for p in sorted(st.root):
                    if p == path or not p.startswith(path):
                        continue
                    rest = p[len(path):].rstrip("/")
                    if "/" not in rest:
                        entries.append((p, p.endswith("/")))
        lines = ['<?xml version="1.0" encoding="utf-8"?>', '<D:multistatus xmlns:D="DAV:">']
        for p, is_coll in entries:
            href = urllib.parse.quote(p, safe="/")
            lines.append("  <D:response>")
            lines.append(f"    <D:href>{href}</D:href>")
            lines.append("    <D:propstat><D:prop>")
            lines.append("      <D:resourcetype>" + ("<D:collection/>" if is_coll else "") + "</D:resourcetype>")
            if not is_coll:
                lines.append(f"      <D:getcontentlength>{len(st.root[p])}</D:getcontentlength>")
            lines.append("    </D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>")
            lines.append("  </D:response>")
        lines.append("</D:multistatus>")
        body = "\n".join(lines).encode("utf-8")
        self._send(207, body)

    def do_GET(self):
        if not self._guard():
            return
        path = self._path()
        st = self.server.state
        with st.lock:
            data = st.root.get(path)
        if data is None or path.endswith("/"):
            self._send(404, b"not found", content_type="text/plain")
            return
        self._send(200, data, content_type="application/json; charset=utf-8")

    def do_PUT(self):
        if not self._guard():
            return
        # _guard already drained the body; read it again is impossible, so stash it there.
        body = self.server.state.last_body
        path = self._path()
        st = self.server.state
        with st.lock:
            parent = path.rsplit("/", 1)[0] + "/"
            if parent not in st.root:
                self._send(409, b"conflict", content_type="text/plain")
                return
            if path.endswith("/"):
                self._send(405, b"cannot PUT a collection", content_type="text/plain")
                return
            existed = path in st.root
            st.root[path] = body
        self._send(204 if existed else 201)

    def do_MKCOL(self):
        if not self._guard():
            return
        path = self._path().rstrip("/") + "/"
        st = self.server.state
        with st.lock:
            parent = path.rstrip("/").rsplit("/", 1)[0] + "/"
            if parent not in st.root:
                self._send(409, b"conflict", content_type="text/plain")
                return
            if path in st.root:
                self._send(405, b"already exists", content_type="text/plain")
                return
            st.root[path] = None
        self._send(201)

    def do_DELETE(self):
        if not self._guard():
            return
        path = self._path()
        st = self.server.state
        with st.lock:
            if path not in st.root:
                self._send(404, b"not found", content_type="text/plain")
                return
            del st.root[path]
        self._send(204)


def start_mock(root="/dav/", username="tester", password="secret-app-password"):
    state = State({"/": None, "/dav/": None})
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    srv.state = state
    srv.username = username
    srv.password = password
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    port = srv.server_address[1]
    return srv, state, f"http://127.0.0.1:{port}/"


if __name__ == "__main__":
    srv, state, base = start_mock()
    print(base, flush=True)
    threading.Event().wait()
