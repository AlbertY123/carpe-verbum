"""Generate the icon set.

Drawn as SVG and rasterised with cairosvg, so there is no binary asset in the
repository and the icon can be changed by editing a few numbers.

Maskable icons need their content inside a safe circle of 80% diameter, because
Android crops the icon to whatever shape the launcher uses. So the maskable
variants use a full-bleed background and a smaller mark, while the plain
variants use a rounded square.
"""

from pathlib import Path

import cairosvg

OUT = Path(__file__).resolve().parent.parent / "src" / "icons"

RED = "#a3282a"
DEEP = "#7d1d20"
GOLD = "#d8a94a"
CREAM = "#fdf6ea"


def svg(size: int, *, maskable: bool) -> str:
    """The mark: a serif V over a laurel arc, in gilt on Pompeian red."""
    # A maskable icon must survive a circular crop, so the mark shrinks and the
    # background bleeds to the edges.
    scale = 0.62 if maskable else 0.78
    cx = size / 2
    mark = size * scale

    if maskable:
        background = f'<rect width="{size}" height="{size}" fill="url(#g)"/>'
    else:
        r = size * 0.22
        background = (
            f'<rect width="{size}" height="{size}" rx="{r}" ry="{r}" fill="url(#g)"/>'
        )

    font = mark * 0.72
    laurel_r = mark * 0.42
    stroke = max(2.0, size * 0.018)

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}"
     viewBox="0 0 {size} {size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{RED}"/>
      <stop offset="1" stop-color="{DEEP}"/>
    </linearGradient>
  </defs>
  {background}
  <circle cx="{cx}" cy="{cx}" r="{laurel_r * 1.16}" fill="none"
          stroke="{GOLD}" stroke-width="{stroke * 1.5}" stroke-opacity="0.9"/>
  <text x="{cx}" y="{cx + font * 0.355}" text-anchor="middle"
        font-family="Palatino, 'Palatino Linotype', Georgia, serif"
        font-size="{font}" font-weight="700" fill="{CREAM}">V</text>
</svg>"""


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-180.png", 180, False),
        ("icon-maskable-192.png", 192, True),
        ("icon-maskable-512.png", 512, True),
        ("favicon-64.png", 64, False),
    ]
    for name, size, maskable in jobs:
        cairosvg.svg2png(
            bytestring=svg(size, maskable=maskable).encode("utf-8"),
            write_to=str(OUT / name),
            output_width=size,
            output_height=size,
        )
        print(f"  {name:26s} {size}x{size}")
    print(f"{len(jobs)} icons written to {OUT}")


if __name__ == "__main__":
    main()
