"""Launch the local jukebox without disturbing another project's port."""
import json
import socket
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def available(port):
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


port = next((p for p in range(8766, 8786) if available(p)), None)
if port is None:
    raise SystemExit("No free local port in 8766–8785")


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".glb": "model/gltf-binary", ".js": "text/javascript",
                      ".mp3": "audio/mpeg"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)


url = f"http://127.0.0.1:{port}/"
(ROOT / "runtime.json").write_text(json.dumps({"url": url, "port": port}, indent=2) + "\n")
print(f"Astro-Matic Jukebox: {url}", flush=True)
with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
    server.serve_forever()
