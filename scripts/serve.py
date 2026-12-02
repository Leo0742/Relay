"""Open the built app on a local HTTP server."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import webbrowser

root = Path(__file__).resolve().parents[1] / "dist"
if not (root / "index.html").is_file():
    raise SystemExit("Build missing. Run npm ci && npm run build first.")

handler = partial(SimpleHTTPRequestHandler, directory=str(root))
try:
    server = ThreadingHTTPServer(("127.0.0.1", 8765), handler)
except OSError:
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)

url = f"http://127.0.0.1:{server.server_address[1]}/"
print(f"Relay is ready: {url}\nKeep this terminal open. Press Ctrl+C to stop.")
webbrowser.open(url)

try:
    server.serve_forever()
except KeyboardInterrupt:
    print("\nRelay stopped.")
finally:
    server.server_close()
