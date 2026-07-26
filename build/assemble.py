"""Build the deployable copy in dist/.

Copies src/ verbatim and stamps the service worker's cache name with a content
hash. The stamp matters: the worker serves cache-first, so without a new cache
name an installed copy would keep showing the old word list forever, and a
correction to a definition could never reach anyone who had already installed.
"""

import hashlib
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
# GitHub Pages serves from the repository root or from docs/, and docs/ keeps
# the deployable copy out of the way of the source.
DIST = ROOT / "docs"

SKIP = {".DS_Store"}


def content_hash() -> str:
    """A short digest of everything that ships, so the stamp changes when it does."""
    digest = hashlib.sha256()
    for path in sorted(SRC.rglob("*")):
        if path.is_file() and path.name not in SKIP:
            digest.update(path.relative_to(SRC).as_posix().encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


def main() -> None:
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(SRC, DIST, ignore=shutil.ignore_patterns(*SKIP))

    stamp = content_hash()
    sw = DIST / "sw.js"
    text = sw.read_text(encoding="utf-8")
    text, n = re.subn(r"const BUILD = '[^']*';", f"const BUILD = '{stamp}';", text)
    if n != 1:
        raise SystemExit("could not stamp the service worker cache name")
    sw.write_text(text, encoding="utf-8")

    # Every asset the worker precaches must actually exist, or an installed
    # copy silently loses part of itself offline.
    listed = re.findall(r"^\s*'\./([^']+)',", text, re.M)
    missing = [name for name in listed if name and not (DIST / name).exists()]
    if missing:
        raise SystemExit(f"service worker lists files that do not exist: {missing}")

    files = [p for p in DIST.rglob("*") if p.is_file()]
    total = sum(p.stat().st_size for p in files)
    print(f"docs/ built: {len(files)} files, {total / 1024:.0f} KB")
    print(f"cache stamp: {stamp}")
    print(f"precached  : {len(listed)} assets, all present")


if __name__ == "__main__":
    main()
