"""
devserver.py - serves your frontend AND forwards /api/* to the Django backend,
so the browser sees ONE address and keeps the login cookie.

Put this file in your farmtrack folder (next to the 'pages' folder), then run:

    python devserver.py http://192.168.5.12:8000 8080

  first argument  = backend address (your developer's IP and port)
  second argument = port for this server (default 8080)

Open:  http://127.0.0.1:8080/pages/auth/login.html
"""
import sys, os, re, http.client
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse

TARGET = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8080
T = urlparse(TARGET)
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
       "te", "trailers", "transfer-encoding", "upgrade", "content-length"}

os.chdir(os.path.dirname(os.path.abspath(__file__)))


class Handler(SimpleHTTPRequestHandler):
    def _proxy(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP}
        headers["Host"] = T.netloc
        ck = self.headers.get("Cookie", "")
        print("   [proxy]", self.command, self.path, "| cookies sent:",
              ", ".join(c.split("=")[0].strip() for c in ck.split(";") if c.strip()) or "NONE")
        if "Origin" in headers:
            headers["Origin"] = TARGET          # so Django's CSRF origin check passes
        if "Referer" in headers:
            headers["Referer"] = TARGET + self.path
        try:
            conn = http.client.HTTPConnection(T.hostname, T.port or 80, timeout=30)
            conn.request(self.command, self.path, body=body, headers=headers)
            resp = conn.getresponse()
            data = resp.read()
        except Exception as e:
            self.send_error(502, "Cannot reach backend %s (%s)" % (TARGET, e))
            return
        self.send_response(resp.status, resp.reason)
        for k, v in resp.getheaders():           # keeps every Set-Cookie line
            if k.lower() in HOP:
                continue
            if k.lower() == "set-cookie":
                name = v.split("=", 1)[0]
                print("   [proxy] backend set cookie:", name, "| flags:",
                      ", ".join(re.findall(r"(?i)(secure|samesite=\w+|domain=[^;]+)", v)) or "none")
                # make the cookie acceptable on plain http at this address
                v = re.sub(r"(?i);\s*domain=[^;]*", "", v)
                v = re.sub(r"(?i);\s*secure", "", v)
                v = re.sub(r"(?i);\s*samesite=none", "; SameSite=Lax", v)
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        conn.close()

    def _route(self):
        if self.path.startswith("/api/"):
            self._proxy()
            return True
        return False

    def do_GET(self):
        if not self._route(): super().do_GET()

    def do_HEAD(self):
        if not self._route(): super().do_HEAD()

    def do_POST(self): self._route() or self.send_error(405)
    def do_PUT(self): self._route() or self.send_error(405)
    def do_PATCH(self): self._route() or self.send_error(405)
    def do_DELETE(self): self._route() or self.send_error(405)
    def do_OPTIONS(self): self._route() or self.send_error(405)


print("Frontend : http://127.0.0.1:%d/pages/auth/login.html" % PORT)
print("Proxying : /api/*  ->  %s" % TARGET)
ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()