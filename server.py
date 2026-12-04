#!/usr/bin/env python3
"""Minimal zero-dependency static server with gzip compression for Firewall Smash."""
import gzip
import http.server
import os
import socketserver
import sys

COMPRESS_EXTS = {'.html', '.css', '.js', '.json', '.svg', '.txt'}


class GzipHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Vary', 'Accept-Encoding')
        super().end_headers()

    def do_GET(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            index = os.path.join(path, 'index.html')
            if os.path.isfile(index):
                path = index
        ext = os.path.splitext(path)[1].lower()
        accepts_gzip = 'gzip' in self.headers.get('Accept-Encoding', '')
        if accepts_gzip and ext in COMPRESS_EXTS and os.path.isfile(path):
            try:
                with open(path, 'rb') as f:
                    raw = f.read()
                compressed = gzip.compress(raw, compresslevel=6)
                ctype = self.guess_type(path)
                self.send_response(200)
                self.send_header('Content-Type', ctype)
                self.send_header('Content-Encoding', 'gzip')
                self.send_header('Content-Length', str(len(compressed)))
                self.end_headers()
                self.wfile.write(compressed)
                return
            except OSError:
                pass
        super().do_GET()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    bind = sys.argv[2] if len(sys.argv) > 2 else '127.0.0.1'
    directory = os.path.dirname(os.path.abspath(__file__))
    os.chdir(directory)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer((bind, port), GzipHandler) as httpd:
        print(f'Serving Firewall Smash (gzip) on http://{bind}:{port}/', flush=True)
        httpd.serve_forever()


if __name__ == '__main__':
    main()
