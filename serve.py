"""Serve only the bundled application on loopback. No external dependencies."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
from urllib.request import urlopen
import webbrowser

ROOT = Path(__file__).resolve().parent / "dist"
URL = "http://127.0.0.1:5180/"


class Handler(SimpleHTTPRequestHandler):
    extensions_map = dict(SimpleHTTPRequestHandler.extensions_map,
                          **{".mjs": "text/javascript", ".wasm": "application/wasm"})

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
