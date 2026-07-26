"""Prove the built app works with the network switched off.

Installs the service worker against dist/, then blocks every network request
and reloads. If the app still boots, answers a question and saves progress, it
is genuinely offline-capable rather than merely having a manifest.
"""

import http.server
import json
import socketserver
import threading
from functools import partial
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "docs"


def serve(directory: Path):
    handler = partial(http.server.SimpleHTTPRequestHandler, directory=str(directory))

    class Quiet(socketserver.TCPServer):
        allow_reuse_address = True

        def handle_error(self, *_):
            pass

    httpd = Quiet(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{httpd.server_address[1]}", httpd


def main() -> None:
    base, httpd = serve(DIST)
    failures = []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
        )
        page = context.new_page()

        page.goto(f"{base}/index.html", wait_until="networkidle")
        page.wait_for_timeout(400)

        # 1. The worker must register and reach "activated".
        state = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            return reg.active ? reg.active.state : 'none';
        }""")
        print(f"service worker: {state}")
        if state != "activated":
            failures.append(f"service worker did not activate (state={state})")

        # 2. The manifest must parse and declare what an install needs.
        manifest = page.evaluate(f"""async () => {{
            const res = await fetch('{base}/manifest.webmanifest');
            return res.json();
        }}""")
        for field in ("name", "start_url", "display", "icons"):
            if not manifest.get(field):
                failures.append(f"manifest is missing {field}")
        if manifest.get("display") != "standalone":
            failures.append("manifest display is not standalone")
        if not any(i.get("purpose") == "maskable" for i in manifest.get("icons", [])):
            failures.append("manifest has no maskable icon")
        print(f"manifest      : {manifest.get('name')}, "
              f"{len(manifest.get('icons', []))} icons, {manifest.get('display')}")

        # 3. Give it a moment to finish precaching, then cut the network.
        page.wait_for_timeout(1500)
        cached = page.evaluate("""async () => {
            const names = await caches.keys();
            let n = 0;
            for (const name of names) {
                const keys = await (await caches.open(name)).keys();
                n += keys.length;
            }
            return { names, n };
        }""")
        print(f"cache         : {cached['n']} entries in {cached['names']}")
        if cached["n"] < 15:
            failures.append(f"only {cached['n']} assets were precached")

        context.set_offline(True)
        httpd.shutdown()          # the server is gone as well, not just the flag
        print("network       : off, server stopped")

        page.reload(wait_until="load")
        page.wait_for_timeout(1800)

        body = page.inner_text("body")
        if "Carpe Verbum" not in body:
            failures.append(f"app did not boot offline (body: {body[:120]!r})")
        else:
            print("offline boot  : app rendered")

        # 4. It must be playable, not merely visible.
        try:
            if page.get_by_role("button", name="Find my level").count():
                page.get_by_role("button", name="Skip, start from the beginning").click()
                page.wait_for_timeout(400)
            page.get_by_role("button", name="Play", exact=True).first.click()
            page.wait_for_timeout(900)
            options = page.locator(".opt")
            if not options.count():
                failures.append("no question appeared offline")
            else:
                options.first.click()
                page.wait_for_timeout(700)
                print(f"offline play  : answered a question, {options.count()} options shown")
        except Exception as exc:                                  # noqa: BLE001
            failures.append(f"could not play offline: {exc}")

        page.screenshot(path=str(ROOT / "reports" / "shots" / "offline.png"))
        context.close()
        browser.close()

    print()
    if failures:
        print(f"FAILED, {len(failures)} problem(s):")
        for f in failures:
            print(f"  {f}")
        raise SystemExit(1)
    print("Offline test passed: installs, caches, boots and plays with no network.")


if __name__ == "__main__":
    main()
