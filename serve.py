#!/usr/bin/env python3
"""Lokalni server za EW Skener.

Treba ti samo ako browser blokira direktne pozive ka fapi.binance.com (CORS).
Pokretanje:  python3 serve.py   (ili dupli klik na Windowsu)
Zatim otvori http://127.0.0.1:8765/ew-skener.html

Server prosleđuje samo javne GET zahteve /binance/fapi/* i /binance/futures/data/* ka fapi.binance.com.
Ne zaobilazi Binance-ovu blokadu lokacije: odgovor 451 stiže do skenera takav kakav je.
Nema ključeva, nema naloga, ništa se ne šalje osim zahteva za tržišne podatke.
"""
import http.server
import os
import urllib.error
import urllib.request
import webbrowser

PORT = 8765
UPSTREAM = "https://fapi.binance.com"
PREFIXES = ("/binance/fapi/v1/", "/binance/fapi/v2/", "/binance/futures/data/")


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith(PREFIXES):
            return self.proxy()
        return super().do_GET()

    def fetch(self, url):
        req = urllib.request.Request(url, headers={"User-Agent": "ew-skener/1.0", "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read(), r.status, r.headers.get("Retry-After")
        except urllib.error.HTTPError as e:
            return e.read(), e.code, e.headers.get("Retry-After")

    def proxy(self):
        body, status, retry = b"", 502, None
        try:
            body, status, retry = self.fetch(UPSTREAM + self.path[len("/binance"):])
        except Exception as e:  # mreža nedostupna
            body, status = ('{"code":-1,"msg":"%s"}' % type(e).__name__).encode(), 502
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        if retry:
            self.send_header("Retry-After", retry)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    port = int(os.environ.get("EWS_PORT", PORT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    link = f"http://127.0.0.1:{port}/ew-skener.html"
    print(f"EW Skener radi na {link}  (Ctrl+C za kraj)")
    if not os.environ.get("EWS_NO_BROWSER"):
        try:
            webbrowser.open(link)
        except Exception:
            pass
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
