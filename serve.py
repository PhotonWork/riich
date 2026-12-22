"""Serve only the bundled application on loopback. No external dependencies."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import re
from urllib.error import URLError
from urllib.request import Request
from urllib.request import urlopen
import webbrowser
import player_api

ROOT = Path(__file__).resolve().parent / "dist"
URL = "http://127.0.0.1:5180/"


class Handler(SimpleHTTPRequestHandler):
    # Windows file associations may otherwise serve modules as plain text.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
        ".css": "text/css", ".svg": "image/svg+xml", ".wav": "audio/wav",
        ".json": "application/json", ".safetensors": "application/octet-stream",
    }

    def do_POST(self):
        player_api.handle(self)

    def do_GET(self):
        if self.path.split("?")[0] == "/player":
            self.path = "/index.html"
            return super().do_GET()
        # No arbitrary proxy targets. Only the public Tenhou log identifier is sent.
        match = re.fullmatch(r"/api/tenhou/([0-9]{10}gm-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{8})",self.path,re.I)
        if not match:
            return super().do_GET()
        if self.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin","none"):
            return self.send_error(403)
        try:
            req = Request("https://tenhou.net/0/log/?" + match.group(1), headers={"User-Agent": "Riich/1.0"})
            with urlopen(req, timeout=18) as response:
                data = response.read(2 * 1024 * 1024 + 1)
            if len(data)>2*1024*1024 or not (b"<mjloggm" in data[:256] or data.startswith(bytes([31,139]))):
                return self.send_error(404)
        except (URLError, OSError):
            return self.send_error(502)
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control","no-store")
        self.end_headers()
        self.wfile.write(data)

    def translate_path(self, path):
        # Git tracks generated bundles in dist and shared resources only once in public.
        built = Path(super().translate_path(path))
        relative = built.relative_to(ROOT)
        shared = ROOT.parent / "public" / relative
        return str(shared if shared.is_file() else built)

    def list_directory(self, path):
        return self.send_error(404)

    def log_message(self, *args):
        pass


def main():
    if not player_api.MODEL.is_file() or player_api.MODEL.stat().st_size != 51487700:
        sys.exit("找不到完整的 Miai 模型，请先将整个 ZIP 解压，再启动。")
    if not (ROOT / "index.html").exists():
        sys.exit("找不到 dist，请在项目目录运行 pnpm build。")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 5180), partial(Handler, directory=str(ROOT)))
    except OSError:
        try:
            with urlopen(URL, timeout=2) as page:
                if "雀研".encode() in page.read(4096):
                    webbrowser.open(URL)
                    return
        except OSError:
            pass
        sys.exit("端口 5180 被其他程序占用。请关闭占用该端口的程序后重试。")
    with server:
        print(f"雀研运行在 {URL}，关闭此窗口或按 Control + C 停止。", flush=True)
        if "--no-browser" not in sys.argv:
            webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
