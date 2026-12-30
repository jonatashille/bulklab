#!/usr/bin/env python3
"""Gera os ícones do PWA, o logo.png e os ícones de grupo muscular.

Decisão de Jonatas em 28/12/2026: a marca nova é o hexágono com
haltere em traço (apps/web/src/Logo.tsx) e o ícone do PWA é a
versão escura — fundo escuro do tema, traço verde menta.

Grupos musculares (30/12/2026, mock aprovado): os 14 desenhos são
os da folha que Jonatas enviou (assets/grupos-musculares-fonte.jpg,
grade 5×3 com o nome embaixo de cada desenho). Cada desenho é
recortado da célula dele — sem o nome e sem o fundo — e salvo como
máscara alfa monocromática em apps/web/public/icons/grupos/: o app
tinge a máscara com var(--accent) via CSS mask, então o mesmo
arquivo sai verde escuro no tema claro e verde menta no escuro,
sem quadrado preto. `generico.png` é o haltere de reserva para
exercício sem grupo ou com grupo fora dos 14.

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


# Grade da folha enviada: 5 colunas (centros medidos na imagem
# 1080×720) e 3 fileiras; cada faixa vertical para antes do nome
# escrito embaixo do desenho, então o recorte nunca pega o texto.
GROUP_ROWS = [
    ["abdomen", "aerobio", "antebraco", "biceps", "costas"],
    ["funcional", "gluteos", "manguito", "ombro", "panturrilha"],
    ["peitoral", "posterior", "quadriceps", "triceps"],
]
GROUP_COL_CENTERS = [126, 336, 541, 751, 955]
GROUP_ROW_BANDS = [(20, 205), (250, 430), (475, 652)]
GROUP_SIZE = 160  # ~3,5× os 46px do card: nítido em tela retina, leve


def group_mask(cell: Image.Image) -> Image.Image:
    """Desenho preto sobre fundo claro vira máscara alfa: tinta vira
    opaco, fundo vira transparente, o cinza da borda vira meio-tom
    (é o anti-aliasing original do desenho, preservado)."""
    lut = [max(0, min(255, round((248 - v) * 255 / 215))) for v in range(256)]
    alpha = cell.point(lut)
    bbox = alpha.point(lambda v: 255 if v > 24 else 0).getbbox()
    if bbox is None:
        raise ValueError("célula sem desenho")
    pad = 6
    box = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
           min(cell.width, bbox[2] + pad), min(cell.height, bbox[3] + pad))
    drawing = alpha.crop(box)
    # Encaixa no quadrado final mantendo a proporção, com respiro.
    inner = GROUP_SIZE - 16
    scale = min(inner / drawing.width, inner / drawing.height)
    size = (round(drawing.width * scale), round(drawing.height * scale))
    drawing = drawing.resize(size, Image.LANCZOS)
    canvas = Image.new("L", (GROUP_SIZE, GROUP_SIZE), 0)
    canvas.paste(drawing, ((GROUP_SIZE - size[0]) // 2,
                           (GROUP_SIZE - size[1]) // 2))
    return canvas


def draw_generic_mask() -> Image.Image:
    """Haltere de reserva, no mesmo traço do haltere do card atual."""
    big = GROUP_SIZE * SS
    img = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(img)
    s = big / 24  # mesmo viewBox 24 do haltere inline do Treino
    for x, y, w, h in [(2, 8, 2.6, 8), (5.4, 5.5, 2.8, 13),
                       (8.2, 10.8, 7.6, 2.4), (15.8, 5.5, 2.8, 13),
                       (19.4, 8, 2.6, 8)]:
        d.rounded_rectangle([x * s, y * s, (x + w) * s, (y + h) * s],
                            radius=1 * s, fill=255)
    return img.resize((GROUP_SIZE, GROUP_SIZE), Image.LANCZOS)


def save_mask(alpha: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # Alfa em 17 degraus + LA (cinza+alfa): metade do peso no
    # precache do PWA, sem diferença visível numa máscara tingida.
    alpha = alpha.point(lambda v: round(v / 17) * 17)
    img = Image.merge("LA", (Image.new("L", alpha.size, 255), alpha))
    img.save(path, optimize=True)
    print(path.relative_to(ROOT), f"{alpha.width}x{alpha.height}",
          f"{path.stat().st_size} bytes")


def generate_group_icons() -> None:
    source = Image.open(ROOT / "assets/grupos-musculares-fonte.jpg")
    gray = source.convert("L")
    if gray.size != (1080, 720):
        raise ValueError(f"folha fonte inesperada: {gray.size}")
    out = ROOT / "apps/web/public/icons/grupos"
    for row, (y0, y1) in zip(GROUP_ROWS, GROUP_ROW_BANDS):
        for name, center in zip(row, GROUP_COL_CENTERS):
            cell = gray.crop((center - 108, y0, center + 108, y1))
            save_mask(group_mask(cell), out / f"{name}.png")
    save_mask(draw_generic_mask(), out / "generico.png")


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
    generate_group_icons()


if __name__ == "__main__":
    main()
