"""Download the source data the build needs.

Run this first from a clean clone. The two Collatinus files are not committed
(they are GPL v2+ and are build-time inputs only), so parse_words.py cannot run
until they are here.

  DCC Latin Core Vocabulary   CC BY-SA 3.0   the vocabulary itself
  Collatinus lemmes.la        GPL v2+        gender, stems, LASLA frequency
  Collatinus modeles.la       GPL v2+        inflection models, for reference
"""

import urllib.request
from pathlib import Path

SOURCES = Path(__file__).resolve().parent / "sources"

FILES = [
    ("dcc.csv",
     "https://dcc.dickinson.edu/latin-core-list.csv",
     "DCC Latin Core Vocabulary (CC BY-SA 3.0)"),
    ("lemmes.la",
     "https://raw.githubusercontent.com/biblissima/collatinus/master/bin/data/lemmes.la",
     "Collatinus lemmas (GPL v2+, build-time only)"),
    ("modeles.la",
     "https://raw.githubusercontent.com/biblissima/collatinus/master/bin/data/modeles.la",
     "Collatinus inflection models (GPL v2+, build-time only)"),
]


def main() -> None:
    SOURCES.mkdir(parents=True, exist_ok=True)
    for name, url, what in FILES:
        target = SOURCES / name
        if target.exists():
            print(f"  {name:14s} already here ({target.stat().st_size / 1024:.0f} KB)")
            continue
        print(f"  {name:14s} fetching {what}")
        with urllib.request.urlopen(url, timeout=90) as response:
            target.write_bytes(response.read())
        print(f"  {name:14s} {target.stat().st_size / 1024:.0f} KB")
    print(f"\nSources are in {SOURCES}")


if __name__ == "__main__":
    main()
