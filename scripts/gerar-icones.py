#!/usr/bin/env python3
"""Gera os ícones do PWA e o logo.png a partir da marca em traço.

Decisão de Jonatas em 28/12/2026: a marca nova é o hexágono com
haltere em traço (apps/web/src/Logo.tsx) e o ícone do PWA é a
versão escura — fundo escuro do tema, traço verde menta.

Uso: python3 scripts/gerar-icones.py   (requer Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = (11, 15, 12, 255)        # --bg do tema escuro (#0b0f0c)
MINT = (184, 240, 205, 255)   # --accent do tema escuro (#b8f0cd)
SS = 4                        # supersampling para o traço sair liso


def draw_mark(size: int, mark_fraction: float) -> Image.Image:
    """Marca centrada num quadrado escuro; mark_fraction é quanto do
    lado a marca ocupa (maskable usa menos, pela zona segura)."""
    big = size * SS
    img = Image.new("RGBA", (big, big), BG)
    d = ImageDraw.Draw(img)
    mark = big * mark_fraction
    off = (big - mark) / 2
    s = mark / 48  # viewBox do Logo.tsx
    w = max(2, round(2.2 * s))

    def pt(x: float, y: float) -> tuple[float, float]:
        return (off + x * s, off + y * s)

    hexagon = [pt(24, 3.2), pt(42.2, 13.8), pt(42.2, 34.2),
               pt(24, 44.8), pt(5.8, 34.2), pt(5.8, 13.8)]
    d.polygon(hexagon, outline=MINT, width=w)
    d.line([pt(18.2, 24), pt(29.8, 24)], fill=MINT, width=w)
    for x in (12.2, 30.6):
        d.rounded_rectangle(
            [*pt(x, 18.2), *pt(x + 5.2, 29.8)],
            radius=1.4 * s, outline=MINT, width=w)
    d.line([pt(9.6, 20.4), pt(9.6, 27.6)], fill=MINT, width=w)
    d.line([pt(38.4, 20.4), pt(38.4, 27.6)], fill=MINT, width=w)
    return img.resize((size, size), Image.LANCZOS)


def draw_badge(size: int) -> Image.Image:
    """Badge da notificação (30/12/2026): só o haltere dentro do
    hexágono, fundo transparente e monocromático — é assim que o
    Android desenha o ícone pequeno na barra de status, tingindo
    pela máscara alfa. Sem o fundo escuro nem o nome do app."""
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    mark = big * 0.92
    off = (big - mark) / 2
    s = mark / 48
    # Traço mais grosso que o do ícone: em 24dp na barra de status,
    # o traço fino some.
    w = max(3, round(3.4 * s))
    white = (255, 255, 255, 255)

    def pt(x: float, y: float) -> tuple[float, float]:
        return (off + x * s, off + y * s)

    hexagon = [pt(24, 3.2), pt(42.2, 13.8), pt(42.2, 34.2),
               pt(24, 44.8), pt(5.8, 34.2), pt(5.8, 13.8)]
    d.polygon(hexagon, outline=white, width=w)
    d.line([pt(18.2, 24), pt(29.8, 24)], fill=white, width=w)
    for x in (12.2, 30.6):
        d.rounded_rectangle(
            [*pt(x, 18.2), *pt(x + 5.2, 29.8)],
            radius=1.4 * s, outline=white, width=w)
    d.line([pt(9.6, 20.4), pt(9.6, 27.6)], fill=white, width=w)
    d.line([pt(38.4, 20.4), pt(38.4, 27.6)], fill=white, width=w)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    icons = ROOT / "apps/web/public/icons"
    targets = [
        (icons / "icon-192.png", 192, 0.80),
        (icons / "icon-512.png", 512, 0.80),
        (icons / "icon-maskable-192.png", 192, 0.62),
        (icons / "icon-maskable-512.png", 512, 0.62),
        (ROOT / "assets/logo.png", 1024, 0.80),
        (ROOT / "apps/web/public/logo.png", 1024, 0.80),
    ]
    for path, size, fraction in targets:
        draw_mark(size, fraction).save(path)
        print(path.relative_to(ROOT), f"{size}x{size}")
    badge = icons / "badge-96.png"
    draw_badge(96).save(badge)
    print(badge.relative_to(ROOT), "96x96 transparente")


if __name__ == "__main__":
    main()
