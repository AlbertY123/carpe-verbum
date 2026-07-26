"""Drive the app in a real browser and photograph it.

The point is not to prove the files exist, it is to see what a player sees. So
this runs a genuine phone viewport, taps through real interactions, and writes
PNGs that get looked at.

Any console error or failed request is collected and reported, because a broken
import shows up as a blank screen that a screenshot alone would not explain.
"""

import argparse
import json
import http.server
import socketserver
import threading
from functools import partial
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
SHOTS = ROOT / "reports" / "shots"

# iPhone 14 logical viewport: the size this app is designed against.
VIEWPORT = {"width": 390, "height": 844}


def serve(directory: Path, port: int = 0) -> tuple[str, socketserver.TCPServer]:
    handler = partial(http.server.SimpleHTTPRequestHandler, directory=str(directory))

    class Quiet(socketserver.TCPServer):
        allow_reuse_address = True

        def handle_error(self, request, client_address):
            pass

    httpd = Quiet(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return f"http://127.0.0.1:{httpd.server_address[1]}", httpd


def answer_correctly(page, words_by_display, words_by_gloss) -> bool:
    """Click the right option, by looking the prompt up in the real word list.

    Clicking blindly kills a three-life run before any wave completes, so the
    screens past the first mistake would never be photographed. This plays the
    game properly instead.
    """
    if not page.locator(".q-prompt").count():
        return False
    prompt = page.locator(".q-prompt").inner_text().strip()
    # inner_text() returns the RENDERED text, and this label is uppercased by
    # CSS, so the comparison has to be case-insensitive.
    kind = page.locator(".q-kind").inner_text().strip().lower()

    if kind.startswith("what does"):          # Latin shown, English wanted
        word = words_by_display.get(prompt)
        target = (word or {}).get("en", [None])[0]
    else:                                      # English shown, Latin wanted
        word = words_by_gloss.get(prompt)
        target = (word or {}).get("lemma")
    if not target:
        return False

    options = page.locator(".opt")
    for i in range(options.count()):
        if options.nth(i).inner_text().strip() == target:
            options.nth(i).click()
            return True
    return False


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dark", action="store_true", help="shoot in dark mode")
    args = ap.parse_args()

    SHOTS.mkdir(parents=True, exist_ok=True)
    base, httpd = serve(SRC)
    scheme = "dark" if args.dark else "light"
    suffix = "-dark" if args.dark else ""

    problems: list[str] = []

    sentence_data = json.loads(
        (SRC / "data" / "sentences.json").read_text(encoding="utf-8"))
    data = json.loads((SRC / "data" / "words.json").read_text(encoding="utf-8"))
    by_display = {w["display"]: w for w in data["words"]}
    by_gloss = {}
    for w in data["words"]:
        by_gloss.setdefault(w["en"][0] if w["en"] else w["lemma"], w)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(
            viewport=VIEWPORT,
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            color_scheme=scheme,
            locale="en-GB",
        )
        page = context.new_page()
        page.on("console", lambda m: problems.append(f"console.{m.type}: {m.text}")
                if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
        page.on("requestfailed",
                lambda r: problems.append(f"requestfailed: {r.url} {r.failure}"))

        def shot(name: str) -> None:
            page.wait_for_timeout(320)
            page.screenshot(path=str(SHOTS / f"{name}{suffix}.png"))
            # Node.append() stringifies whatever it is handed, so a conditional
            # child that evaluates to null renders as the word "null" on screen.
            # That shipped once. Catch it here rather than in a human's eyes.
            text = page.inner_text("body")
            for ghost in ("null", "undefined", "NaN", "[object Object]"):
                if ghost in text.split():
                    problems.append(f"{name}: the text {ghost!r} is visible on screen")
            print(f"  {name}{suffix}.png")

        page.goto(f"{base}/index.html", wait_until="networkidle")
        page.wait_for_timeout(600)
        shot("01-welcome")

        # The opening self-assessment.
        page.get_by_role("button", name="Find my level").click()
        page.wait_for_timeout(400)
        shot("02-warmup")

        # Answer a handful, then stop, which lands on the home screen.
        for i in range(6):
            label = "I know it" if i % 2 == 0 else "Not yet"
            page.get_by_role("button", name=label).click()
            page.wait_for_timeout(120)
        shot("03-warmup-midway")

        page.get_by_label("Stop").click()
        page.wait_for_timeout(500)
        shot("04-home")

        # A real run.
        page.get_by_role("button", name="Play", exact=True).first.click()
        page.wait_for_timeout(700)
        shot("05-blitz")

        # Answer a few questions by tapping the first option each time.
        for _ in range(4):
            options = page.locator(".opt")
            if options.count() == 0:
                break
            options.first.click()
            page.wait_for_timeout(900)
        shot("06-blitz-answered")

        page.get_by_label("End this run").click()
        page.wait_for_timeout(600)
        shot("07-results")

        page.get_by_role("button", name="Home").click()
        page.wait_for_timeout(300)

        for tab, name in [("Collection", "08-collection"),
                          ("Words", "09-words"),
                          ("Progress", "10-progress")]:
            page.get_by_role("button", name=tab).click()
            page.wait_for_timeout(400)
            shot(name)

        page.get_by_role("button", name="Play", exact=True).first.click()
        page.wait_for_timeout(300)
        page.get_by_label("Settings").click()
        page.wait_for_timeout(300)
        shot("11-settings")

        # Translate needs a vocabulary before any sentence unlocks, which is the
        # whole point of the mode. So seed a realistic amount of progress rather
        # than photographing the locked screen and calling it done.
        needed = sorted({wid for s in sentence_data["sentences"] for wid in s["lemmas"]})
        page.evaluate("""(ids) => {
            const raw = localStorage.getItem('carpe-verbum:mirror');
            const state = raw ? JSON.parse(raw) : {};
            state.progress = state.progress || {};
            const card = (box) => ({ box, due: 0, last: 0, right: 3, wrong: 0, streak: 3 });
            for (const id of ids) state.progress[id] = { en: card(3), la: card(2), seen: 3 };
            state.onboarded = true;
            localStorage.setItem('carpe-verbum:mirror', JSON.stringify(state));
        }""", needed)
        # Clear IndexedDB so the mirror is what gets loaded on the next boot.
        page.evaluate("""async () => {
            await new Promise((res) => {
                const req = indexedDB.deleteDatabase('carpe-verbum');
                req.onsuccess = req.onerror = req.onblocked = () => res();
            });
        }""")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)

        page.get_by_role("button", name="Translate").click()
        page.wait_for_timeout(700)
        shot("16-translate")

        # Build an answer so the filled state and the check are photographed too.
        tiles = page.locator(".tr-bank .tr-tile")
        for i in range(min(4, tiles.count())):
            page.locator(".tr-bank .tr-tile:not(.tr-tile--used)").first.click()
            page.wait_for_timeout(140)
        shot("17-translate-building")
        if page.get_by_role("button", name="Check").count():
            page.get_by_role("button", name="Check").click()
            page.wait_for_timeout(700)
            shot("18-translate-checked")
        else:
            problems.append("translate: the Check button never became available")

        page.get_by_label("End").click()
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Home").click()
        page.wait_for_timeout(300)

        # Match, which has its own layout.
        page.get_by_role("button", name="Match").click()
        page.wait_for_timeout(600)
        shot("12-match")
        page.get_by_label("End").click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name="Home").click()
        page.wait_for_timeout(300)

        # The beast list and a fight.
        page.get_by_role("button", name="Beasts").click()
        page.wait_for_timeout(500)
        shot("19-beasts")
        page.get_by_role("button", name="The She-Wolf").click()
        page.wait_for_timeout(700)
        shot("20-boss")
        for _ in range(3):
            options = page.locator(".opt")
            if not options.count():
                break
            options.first.click()
            page.wait_for_timeout(800)
        shot("21-boss-fighting")
        if page.get_by_label("End this run").count():
            page.get_by_label("End this run").click()
            page.wait_for_timeout(600)
        if page.get_by_role("button", name="Home").count():
            page.get_by_role("button", name="Home").click()
            page.wait_for_timeout(300)

        # The shop, which is where denarii finally do something.
        page.get_by_label("Settings").click()
        page.wait_for_timeout(400)
        shot("22-shop")
        page.locator('button.icon-btn[aria-label="Back"]').click()
        page.wait_for_timeout(300)

        # Learn, the quiet mode.
        page.get_by_role("button", name="Learn").click()
        page.wait_for_timeout(600)
        shot("13-learn")
        page.locator('button.icon-btn[aria-label="Back"]').click()
        page.wait_for_timeout(400)

        # Arena, to reach the bank-or-push decision after one wave of five.
        page.get_by_role("button", name="Arena").click()
        page.wait_for_timeout(600)
        shot("14-arena")
        for _ in range(16):
            if page.locator(".bank").count():
                break
            if not answer_correctly(page, by_display, by_gloss):
                break
            page.wait_for_timeout(780)
        if page.locator(".bank").count():
            shot("15-arena-bank")
        else:
            problems.append("arena: never reached the bank-or-push screen")

        # Typing mode, the hard mode, wired to the tested checker.
        page.evaluate("""() => {
            const raw = localStorage.getItem('carpe-verbum:mirror');
            const state = raw ? JSON.parse(raw) : {};
            state.settings = { ...(state.settings || {}), typing: true };
            localStorage.setItem('carpe-verbum:mirror', JSON.stringify(state));
        }""")
        page.evaluate("""async () => {
            await new Promise((res) => {
                const req = indexedDB.deleteDatabase('carpe-verbum');
                req.onsuccess = req.onerror = req.onblocked = () => res();
            });
        }""")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)
        page.get_by_role("button", name="Play", exact=True).first.click()
        page.wait_for_timeout(800)
        shot("23-typing")


        # Mastery must actually reach the collection. This wiring was dead once:
        # production cards never entered the queue, so isMastered could never be
        # true and every panel sat at zero while the app looked healthy.
        war = [w["id"] for w in data["words"] if w["sem"] == "War and Peace"][:9]
        page.evaluate("""(ids) => {
            const card = (box) => ({box, due: 0, last: 0, right: 9, wrong: 0, streak: 9});
            const state = { onboarded: true, progress: {} };
            ids.forEach((id, i) => {
                state.progress[id] = i < 5
                    ? { en: card(5), la: card(5), seen: 9 }
                    : { en: card(5), la: card(3), seen: 9 };
            });
            localStorage.setItem('carpe-verbum:mirror', JSON.stringify(state));
        }""", war)
        page.evaluate("""async () => { await new Promise(r => {
            const q = indexedDB.deleteDatabase('carpe-verbum');
            q.onsuccess = q.onerror = q.onblocked = () => r(); }); }""")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(900)
        chip = page.locator(".chip").nth(2).inner_text()
        if not chip.startswith("5 "):
            problems.append(f"mastery: home chip reads {chip!r}, expected 5 mastered")
        page.get_by_role("button", name="Collection").click()
        page.wait_for_timeout(500)
        lit = page.locator(".tiles i.on").count()
        if lit != 5:
            problems.append(f"mastery: {lit} collection tiles lit, expected 5")
        shot("24-collection-filled")

        context.close()
        browser.close()

    httpd.shutdown()

    print()
    if problems:
        print(f"{len(problems)} problem(s) in the browser:")
        for line in dict.fromkeys(problems):
            print(f"  {line}")
    else:
        print("No console errors, page errors or failed requests.")


if __name__ == "__main__":
    main()
