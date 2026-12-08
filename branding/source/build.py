"""Rebuild every asset in the MiaOfficeManager brand kit (design system v2, Studio).

    python3 branding/source/build.py

Needs Python 3.9+, Pillow and fontTools (`pip install pillow fonttools`), plus
Google Chrome for the PNG lockups, social card, palette sheet and PDF guide. Set
CHROME to the Chrome binary if it is not at the default macOS path. `iconutil`
(macOS only) builds the .icns; elsewhere that one file is skipped.

Everything is derived from two sources so nothing can drift:
  - the M mark below (DESIGN.md section 1.4)
  - the renderer color tokens (DESIGN.md section 3)
"""
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw

KIT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(KIT)
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

# ---------------------------------------------------------------- tokens
def renderer_colors():
    """Read the root token blocks so exports use the live app palette."""
    path = os.path.join(ROOT, "src", "renderer", "src", "design", "tokens.css")
    with open(path, encoding="utf-8") as fh:
        css = re.sub(r"/\*.*?\*/", "", fh.read(), flags=re.S)
    return tuple(
        dict(re.findall(r"--cth-([\w-]+):\s*([^;]+);", re.search(selector + r"\s*\{([^}]+)\}", css).group(1)))
        for selector in (r":root", r":root\[data-cth-theme='dark'\]")
    )


LIGHT, DARK = renderer_colors()
INK, MARK_DARK = LIGHT["ink"], DARK["ink"]
GLASS, GLASS_DARK = LIGHT["blue"], DARK["blue"]
GROUND_LIGHT, GROUND_DARK = LIGHT["bg"], DARK["bg"]
TILE = "#22252B"

NEUTRALS = [(key, LIGHT[key], DARK[key]) for key in (
    "bg", "floor", "card", "card-2", "rail", "chrome", "ink", "ink-2", "ink-3",
    "ink-4", "line", "line-2", "line-input", "neutral-soft",
)]


def accent_values(tokens, hue):
    base = "coral-base" if hue == "coral" else hue
    return tokens[base], tokens[hue + "-soft"], tokens[hue + "-text"]


ACCENTS = {
    hue: (meaning, accent_values(LIGHT, hue), accent_values(DARK, hue))
    for hue, meaning in {
        "coral": "Needs you",
        "green": "Done or connected",
        "blue": "Working and handoffs",
        "violet": "Thinking and questions",
        "amber": "Proposals and warnings",
        "indigo": "Selection and focus",
    }.items()
}
EXTRA = [(key, LIGHT[key], DARK[key]) for key in (
    "coral-strong", "on-coral", "on-green", "on-indigo", "act-request",
)]
# department: roles, l, m, d, acc (light). DESIGN.md 3.4. Dark values are derived.
DEPTS = {
    "front-desk": ("Executive Admin", "#FFE4EC", "#F7C3D2", "#EBA6BA", "#E25A83"),
    "support":    ("Customer Support", "#DDEEFF", "#B4D5F8", "#93BEEE", "#3D8BE6"),
    "sales":      ("Sales Director", "#FFF3CC", "#F8DF95", "#EDCB6E", "#D29B0B"),
    "finance":    ("Finance", "#D8F5E8", "#AEE6CD", "#8DD5B5", "#1FA872"),
    "marketing":  ("Marketing", "#FFE6D8", "#F9C8AE", "#EEB090", "#E57B45"),
    "people":     ("HR Manager", "#EFE6FC", "#D6C5F4", "#C1AAEA", "#8A63E0"),
    "it":         ("IT Engineer, IT Security", "#E0E6F7", "#BAC5E8", "#9DABDA", "#5468C4"),
    "operations": ("Supply Chain, Inventory & Shipping, Quality Control", "#D5F3F4", "#A9E3E5", "#86D2D5", "#169BA3"),
    "team":       ("A new job from the hire wizard", "#EDEBF6", "#D8D5EA", "#C4C0DE", "#6C6884"),
}
SHADOWS = {key: (LIGHT[key], DARK[key]) for key in (
    "shadow-sm", "shadow-md", "shadow-lg", "shadow-hub", "shadow-coral", "ring-select",
)}
RADII = {"r-xs": 3, "r-sm": 6, "r-md": 9, "r-lg": 12, "r-xl": 14, "r-2xl": 16, "r-pill": 999}  # DESIGN.md 6.2


def dark_dept(m, acc):
    """DESIGN.md 3.4: dark pastel families derived from m and acc in HLS."""
    import colorsys

    def hl(hexc, L, S):
        r, g, b = (int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5))
        h, _, _ = colorsys.rgb_to_hls(r, g, b)
        r, g, b = colorsys.hls_to_rgb(h, L, S)
        return "#%02X%02X%02X" % (round(r * 255), round(g * 255), round(b * 255))
    return hl(m, .36, .34), hl(m, .28, .30), hl(m, .22, .28), hl(acc, .70, .80)


# ---------------------------------------------------------------- the mark
# An M roofline with two pods framing Mia's central glass office, in a 16-unit box.
OFFICE_PTS = (
    ((1, 5.7), (4.4, 3.2), (8, 5.7), (11.6, 3.2), (15, 5.7), (15, 12.8),
     (13.05, 12.8), (13.05, 7.75), (10.72, 6.06), (8, 7.8), (5.28, 6.06),
     (2.95, 7.75), (2.95, 12.8), (1, 12.8)),
    ((3.4, 10.02), (6.0, 8.55), (6.0, 12.8), (3.4, 12.8)),
    ((12.6, 10.02), (10.0, 8.55), (10.0, 12.8), (12.6, 12.8)),
)
PANE = (6.5, 9.55, 3.0, 3.25)
MARK_PATH = " ".join("M " + " L ".join(f"{x:g} {y:g}" for x, y in points) + " Z"
                     for points in OFFICE_PTS)


def mark_parts(ink=INK):
    x, y, w, h = PANE
    glass = GLASS_DARK if ink == MARK_DARK else GLASS
    return (f'<path d="{MARK_PATH}" fill="{ink}"/>'
            f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" fill="{glass}"/>')


def mark_svg(ink=INK, ground=None):
    back = f'<rect width="16" height="16" fill="{ground}"/>' if ground else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">{back}{mark_parts(ink)}</svg>\n')


def mark_png(px, ink=INK, ground=None):
    """Rasterize the same geometry as the vector with antialiased edges."""
    size = px * 4
    scale = size / 16
    img = Image.new("RGBA", (size, size), ground or (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for points in OFFICE_PTS:
        draw.polygon([(x * scale, y * scale) for x, y in points], fill=ink)
    x, y, w, h = PANE
    draw.rectangle(tuple(v * scale for v in (x, y, x + w, y + h)),
                   fill=GLASS_DARK if ink == MARK_DARK else GLASS)
    return img.resize((px, px), Image.Resampling.LANCZOS)


# ---------------------------------------------------------------- wordmark
SORA = os.path.join(KIT, "fonts", "sora", "Sora-Variable.ttf")
WORDMARK = "MiaOfficeManager"
WEIGHT = 600      # DESIGN.md section 1.5
TRACK = -0.02     # letter-spacing, em
_SORA = None


def sora():
    """Sora pinned to the wordmark weight (the variable font's default is 400)."""
    global _SORA
    if _SORA is None:
        from fontTools.varLib.instancer import instantiateVariableFont
        _SORA = instantiateVariableFont(TTFont(SORA), {"wght": WEIGHT})
    return _SORA


def kerning(f):
    """Pair kerning from GPOS PairPos lookups (format 1 and 2), in font units."""
    pairs = {}
    if "GPOS" not in f:
        return lambda a, b: 0
    gpos = f["GPOS"].table
    idx = {i for fr in gpos.FeatureList.FeatureRecord if fr.FeatureTag == "kern" for i in fr.Feature.LookupListIndex}
    classes = []
    for i in idx:
        lk = gpos.LookupList.Lookup[i]
        for st in lk.SubTable:
            if lk.LookupType == 9:
                st = st.ExtSubTable
            if getattr(st, "LookupType", 2) != 2 and lk.LookupType not in (2, 9):
                continue
            if st.Format == 1:
                for first, ps in zip(st.Coverage.glyphs, st.PairSet):
                    for pv in ps.PairValueRecord:
                        v = getattr(pv.Value1, "XAdvance", 0) or 0
                        pairs.setdefault((first, pv.SecondGlyph), v)
            elif st.Format == 2:
                classes.append(st)

    def get(a, b):
        if (a, b) in pairs:
            return pairs[(a, b)]
        for st in classes:
            if a not in st.Coverage.glyphs:
                continue
            c1 = st.ClassDef1.classDefs.get(a, 0)
            c2 = st.ClassDef2.classDefs.get(b, 0)
            v = getattr(st.Class1Record[c1].Class2Record[c2].Value1, "XAdvance", 0) or 0
            if v:
                return v
        return 0
    return get


def text_paths(text, size, x0, baseline):
    """Outline text into SVG path data with kerning and tracking. Returns (d, width)."""
    f = sora()
    upm = f["head"].unitsPerEm
    gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
    kern = kerning(f)
    k = size / upm
    x, parts, prev = x0, [], None
    for ch in text:
        name = cmap.get(ord(ch))
        if name is None:
            continue
        if prev:
            x += kern(prev, name) * k
        pen = SVGPathPen(gs)
        gs[name].draw(TransformPen(pen, (k, 0, 0, -k, x, baseline)))
        parts.append(pen.getCommands())
        x += hmtx[name][0] * k + TRACK * size
        prev = name
    return " ".join(p for p in parts if p), x - x0 - TRACK * size


def lockup_svg(layout, ink=INK, mark_ink=INK):
    """Mark plus outlined Sora wordmark. layout: 'horizontal' or 'stacked'. DESIGN.md 1.5."""
    f = sora()
    upm, cap = f["head"].unitsPerEm, f["OS/2"].sCapHeight
    m = 320.0                                  # mark size in SVG units
    size = 0.58 * m / (cap / upm)              # cap height is 58% of the mark
    capk = cap / upm * size
    gap = m * 10 / 26
    pad = m * 2 / 16                           # clear space: 2 cells
    _, tw = text_paths(WORDMARK, size, 0, 0)
    if layout == "horizontal":
        base = pad + m / 2 + capk / 2
        d, _ = text_paths(WORDMARK, size, pad + m + gap, base)
        w, h = pad + m + gap + tw + pad, m + 2 * pad
        mark_at = (pad, pad)
    else:
        m2 = m * 1.6
        pad = m2 * 2 / 16
        w = max(tw, m2) + 2 * pad
        base = pad + m2 + gap + capk
        d, _ = text_paths(WORDMARK, size, (w - tw) / 2, base)
        h = base + pad
        mark_at, m = ((w - m2) / 2, pad), m2
    s_ = m / 16
    mark = (f'<g transform="translate({mark_at[0]:.2f} {mark_at[1]:.2f}) scale({s_:.4f})">{mark_parts(mark_ink)}</g>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}">'
            f'<title>{WORDMARK}</title>{mark}<path d="{d}" fill="{ink}"/></svg>\n'), w, h


# ---------------------------------------------------------------- helpers
def out(rel):
    """Absolute path for a kit file, creating its folder."""
    path = os.path.join(KIT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


def write(rel, data, mode="w"):
    path = out(rel)
    with open(path, mode) as fh:
        fh.write(data)
    return path


def chrome(url, out, w, h, transparent=True, pdf=False):
    if not os.path.exists(CHROME):
        print(f"  skipped {os.path.relpath(out, KIT)} (no Chrome at {CHROME})")
        return
    args = [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
            "--allow-file-access-from-files", "--virtual-time-budget=3000"]
    if pdf:
        args += ["--no-pdf-header-footer", f"--print-to-pdf={out}", url]
    else:
        if transparent:
            args.append("--default-background-color=00000000")
        args += [f"--window-size={w},{h}", f"--screenshot={out}", url]
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def svg_to_png(svg_path, out, width):
    """Rasterize an SVG at an exact pixel width through Chrome."""
    with open(svg_path) as fh:
        svg = fh.read()
    vb = svg.split('viewBox="')[1].split('"')[0].split()
    vw, vh = float(vb[2]), float(vb[3])
    height = round(width * vh / vw)
    tmp = tempfile.NamedTemporaryFile("w", suffix=".html", delete=False)
    tmp.write(f'<html><body style="margin:0;background:transparent">'
              f'<img src="file://{svg_path}" width="{width}" height="{height}" style="display:block"></body></html>')
    tmp.close()
    chrome(f"file://{tmp.name}", out, width, height)
    os.unlink(tmp.name)


def fonts_css(prefix):
    fams = [("Sora", "sora/Sora-Variable.ttf", "100 800"),
            ("IBM Plex Mono", "ibmplexmono/IBMPlexMono-Regular.ttf", "400"),
            ("IBM Plex Mono", "ibmplexmono/IBMPlexMono-Medium.ttf", "500"),
            ("IBM Plex Mono", "ibmplexmono/IBMPlexMono-SemiBold.ttf", "600"),
            ("JetBrains Mono", "jetbrainsmono/JetBrainsMono-Variable.ttf", "100 800")]
    return "".join(f"@font-face{{font-family:'{n}';src:url('{prefix}fonts/{p}');font-weight:{w}}}\n" for n, p, w in fams)


# ---------------------------------------------------------------- builders
def build_logos():
    print("logo/")
    variants = {"light": (INK, None), "dark": (MARK_DARK, None),
                "on-cream": (INK, GROUND_LIGHT), "on-ink": (MARK_DARK, GROUND_DARK)}
    for name, (ink, ground) in variants.items():
        write(f"logo/mark/mark-{name}.svg", mark_svg(ink, ground))
        for px in (16, 32, 64, 128, 256, 512, 1024):
            mark_png(px, ink, ground).save(out(f"logo/mark/png/mark-{name}-{px}.png"))
    for layout in ("horizontal", "stacked"):
        for name, ink, dark_mark in (("light", INK, INK), ("dark", MARK_DARK, MARK_DARK)):
            svg, w, h = lockup_svg(layout, ink, dark_mark)
            p = write(f"logo/lockup/miaofficemanager-lockup-{layout}-{name}.svg", svg)
            for width in ((600, 1200, 2400) if layout == "horizontal" else (400, 800, 1600)):
                svg_to_png(p, out(f"logo/lockup/png/miaofficemanager-lockup-{layout}-{name}-{width}.png"), width)


def app_icon(px):
    """macOS-style tile at any size. DESIGN.md section 1.5."""
    big = 1024
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((100, 100, 923, 923), radius=185, fill=TILE, outline="#444A56", width=2)
    img.alpha_composite(mark_png(640, MARK_DARK), (192, 192))
    return img if px == big else img.resize((px, px), Image.LANCZOS)


def square_icon(px):
    """Square tile, no radius, for Windows, Linux and tiny sizes."""
    return mark_png(px, MARK_DARK, TILE)


def build_app_icon():
    print("app-icon/")
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">'
           f'<rect x="100" y="100" width="824" height="824" rx="185" fill="{TILE}" stroke="#444A56" stroke-width="2"/>'
           f'<g transform="translate(192 192) scale(40)">{mark_parts(MARK_DARK)}</g></svg>\n')
    write("app-icon/icon.svg", svg)
    for px in (1024, 512, 256, 128):
        app_icon(px).save(out(f"app-icon/icon-{px}.png"))
    # .icns: small sizes use the square tile so the mark stays legible
    iconset = tempfile.mkdtemp(suffix=".iconset")
    for base in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            px = base * scale
            im = square_icon(px) if px <= 32 else app_icon(px)
            im.save(os.path.join(iconset, f"icon_{base}x{base}{'@2x' if scale == 2 else ''}.png"))
    if shutil.which("iconutil"):
        subprocess.run(["iconutil", "-c", "icns", iconset, "-o", out("app-icon/icon.icns")], check=True)
    else:
        print("  skipped app-icon/icon.icns (iconutil is macOS only)")
    shutil.rmtree(iconset)
    sizes = [16, 24, 32, 48, 64, 128, 256]
    square_icon(256).save(out("app-icon/icon.ico"), sizes=[(s, s) for s in sizes])


    # electron-builder uses the same app icons as the downloadable kit.
    for source, target in (("icon.svg", "icon.svg"), ("icon-1024.png", "icon.png"),
                           ("icon.ico", "icon.ico"), ("icon.icns", "icon.icns")):
        if source != "icon.icns" or shutil.which("iconutil"):
            shutil.copyfile(out("app-icon/" + source), os.path.join(ROOT, "build", target))


def build_web():
    print("web/")
    write("web/favicon.svg", mark_svg(MARK_DARK, TILE))
    square_icon(32).save(out("web/favicon-32.png"))
    square_icon(48).save(out("web/favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
    tile = Image.new("RGBA", (180, 180), TILE)
    tile.alpha_composite(mark_png(144, MARK_DARK), (18, 18))
    tile.save(out("web/apple-touch-icon.png"))


def build_colors():
    print("colors/")
    depts = {k: {"roles": r, "light": {"l": l, "m": m, "d": d, "acc": a},
                 "dark": dict(zip(("l", "m", "d", "acc"), dark_dept(m, a)))}
             for k, (r, l, m, d, a) in DEPTS.items()}
    tokens = {"version": "2 (Studio)",
              "neutrals": {t: {"light": l, "dark": d} for t, l, d in NEUTRALS},
              "accents": {h: {"meaning": mn, "light": dict(zip(("base", "soft", "text"), lt)),
                              "dark": dict(zip(("base", "soft", "text"), dk))}
                          for h, (mn, lt, dk) in ACCENTS.items()},
              "extra": {t: {"light": l, "dark": d} for t, l, d in EXTRA},
              "departments": depts,
              "shadows": {t: {"light": l, "dark": d} for t, (l, d) in SHADOWS.items()},
              "radii_px": RADII,
              "fonts": {"ui": "Sora", "mono": "IBM Plex Mono", "terminal": "JetBrains Mono"},
              "logo": {"m_on_light": INK, "m_on_dark": MARK_DARK, "glass_light": GLASS, "glass_dark": GLASS_DARK,
                       "icon_tile": TILE, "ground_light": GROUND_LIGHT, "ground_dark": GROUND_DARK}}
    write("colors/colors.json", json.dumps(tokens, indent=2) + "\n")

    css = ["/* MiaOfficeManager tokens, design system v2 (Studio). Generated by branding/source/build.py.",
           "   DESIGN.md sections 3, 4 and 6. Light in :root, dark under [data-theme='dark']. */", ":root {"]
    css += [f"  --mia-{t}: {l};" for t, l, _ in NEUTRALS]
    css += [f"  --mia-{h}: {lt[0]};  --mia-{h}-soft: {lt[1]};  --mia-{h}-text: {lt[2]};" for h, (_, lt, _) in ACCENTS.items()]
    css += [f"  --mia-{t}: {l};" for t, l, _ in EXTRA]
    css += [f"  --mia-dept-{k}-l: {l};  --mia-dept-{k}-m: {m};  --mia-dept-{k}-d: {d};  --mia-dept-{k}-acc: {a};"
            for k, (_, l, m, d, a) in DEPTS.items()]
    css += [f"  --mia-{t}: {l};" for t, (l, _) in SHADOWS.items()]
    css += [f"  --mia-{t}: {v}px;" for t, v in RADII.items()]
    css += ["  --mia-font-ui: 'Sora', system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Noto Sans SC', 'SF Arabic', 'Noto Sans Arabic', sans-serif;",
            "  --mia-font-mono: 'IBM Plex Mono', ui-monospace, 'SF Mono', monospace;",
            "  --mia-font-terminal: 'JetBrains Mono', ui-monospace, monospace;"]
    css += ["}", "", "/* dark theme (the app; the website is light only) */", ":root[data-theme='dark'] {"]
    css += [f"  --mia-{t}: {d};" for t, _, d in NEUTRALS]
    css += [f"  --mia-{h}: {dk[0]};  --mia-{h}-soft: {dk[1]};  --mia-{h}-text: {dk[2]};" for h, (_, _, dk) in ACCENTS.items()]
    css += [f"  --mia-{t}: {d};" for t, _, d in EXTRA]
    for k, (_, l, m, d, a) in DEPTS.items():
        dl, dm, dd, da = dark_dept(m, a)
        css.append(f"  --mia-dept-{k}-l: {dl};  --mia-dept-{k}-m: {dm};  --mia-dept-{k}-d: {dd};  --mia-dept-{k}-acc: {da};")
    css += [f"  --mia-{t}: {d};" for t, (_, d) in SHADOWS.items()]
    css += ["}"]
    write("colors/colors.css", "\n".join(css) + "\n")

    # Adobe Swatch Exchange (Illustrator, Photoshop, InDesign, Figma plugins). Solid colors only.
    def swatch(name, hexv):
        r, g, b = (int(hexv[i:i + 2], 16) / 255 for i in (1, 3, 5))
        nm = (name + "\0").encode("utf-16-be")
        body = struct.pack(">H", len(name) + 1) + nm + b"RGB " + struct.pack(">fff", r, g, b) + struct.pack(">H", 2)
        return struct.pack(">HI", 0x0001, len(body)) + body
    solid = lambda v: v.startswith("#")
    items = [("logo m", INK), ("logo m dark", MARK_DARK), ("glass light", GLASS), ("glass dark", GLASS_DARK), ("icon tile", TILE)]
    items += [(f"{theme} {t}", v) for t, light, dark in [*NEUTRALS, *EXTRA]
              for theme, v in (("light", light), ("dark", dark)) if solid(v)]
    items += [(f"{theme} {h} {role}", v) for h, (_, light, dark) in ACCENTS.items()
              for theme, values in (("light", light), ("dark", dark))
              for role, v in zip(("base", "soft", "text"), values) if solid(v)]
    items += [(f"dept {k} {part}", v) for k, (_, *vals) in DEPTS.items() for part, v in zip(("l", "m", "d", "acc"), vals)]
    blocks = b"".join(swatch(n, v) for n, v in items)
    write("colors/miaofficemanager.ase", b"ASEF" + struct.pack(">HHI", 1, 0, len(items)) + blocks, "wb")

    # swatch sheet
    def chip(hexv, label, sub=""):
        channels = [int(hexv[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        linear = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels]
        luminance = sum(v * weight for v, weight in zip(linear, (.2126, .7152, .0722)))
        fg = "#FFFFFF" if luminance < .179 else "#000000"
        return (f'<div class="c" style="background:{hexv};color:{fg}"><b>{label}</b>'
                f'<span>{hexv}</span><i>{sub}</i></div>')
    rows = []
    for theme, column in (("Light", 1), ("Dark", 2)):
        rows.append(f'<h2>{theme} surfaces</h2><div class="r">' + "".join(
            chip(row[column], row[0]) for row in NEUTRALS if solid(row[column])) + "</div>")
        rows.append(f'<h2>{theme} status colors</h2><div class="r">' + "".join(
            chip(accent[column][0], name, accent[0]) for name, accent in ACCENTS.items()) + "</div>")
    rows.append('<h2>Department pods</h2><div class="r">' + "".join(
        chip(m, k) for k, (_, _, m, _, _) in DEPTS.items()) + "</div>")
    html = (f"<html><head><style>{fonts_css('../')}body{{margin:0;padding:40px;background:{GROUND_LIGHT};font-family:Sora;color:#1A1A1A;width:1520px}}"
            "h1{font-size:34px;font-weight:600;letter-spacing:-.03em;margin:0 0 6px}h2{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:#62656B;margin:24px 0 10px}"
            ".r{display:flex;gap:10px;flex-wrap:wrap}.c{width:128px;height:96px;padding:10px;box-sizing:border-box;border:1px solid #E8E8E4;border-radius:12px;"
            "display:flex;flex-direction:column;font-size:12px}.c b{font-weight:600}.c span{font-family:'IBM Plex Mono';font-size:11px}"
            ".c i{font-style:normal;font-size:10px;margin-top:auto;opacity:.85;line-height:1.2}</style></head><body>"
            f"<h1>MiaOfficeManager colors</h1>{''.join(rows)}</body></html>")
    p = write("colors/_palette.html", html)
    chrome(f"file://{p}", out("colors/palette.png"), 1600, 1080, transparent=False)
    os.unlink(p)


def social_card(name, ref, box, headline, line, shot_css):
    """One 1200 x 630 link preview: lockup, headline, line and URL on the left,
    a crop of a reference screen on the right (DESIGN.md 9.7)."""
    svg, w, h = lockup_svg("horizontal")
    crop = out("social/_shot.png")
    Image.open(os.path.join(KIT, "reference", "studio", ref)).crop(box).save(crop)
    html = (f"<html><head><style>{fonts_css('../')}body{{margin:0;width:1200px;height:630px;overflow:hidden;background:{GROUND_LIGHT};"
            f"font-family:Sora;color:#1A1A1A;position:relative}}"
            f".t{{position:absolute;left:72px;top:0;bottom:0;width:470px;display:flex;flex-direction:column;justify-content:center}}"
            f".l{{width:300px}}.l svg{{width:100%;height:auto;display:block}}"
            f"h1{{font-weight:600;font-size:46px;line-height:1.08;letter-spacing:-.035em;margin:34px 0 14px}}"
            f"p{{font-size:20px;line-height:1.45;margin:0;color:#3F3F42}}"
            f".u{{font-family:'IBM Plex Mono';font-weight:600;font-size:15px;letter-spacing:.08em;margin-top:28px;color:#62656B}}"
            f".s{{position:absolute;{shot_css}}}"
            f"</style></head><body><img class='s' src='_shot.png'><div class='t'><div class='l'>{svg}</div>"
            f"<h1>{headline}</h1><p>{line}</p>"
            f"<div class='u'>MIAOFFICEMANAGER.COM</div></div></body></html>")
    p = write("social/_card.html", html)
    chrome(f"file://{p}", out(f"social/{name}"), 1200, 630, transparent=False)
    os.unlink(p)
    os.unlink(crop)


def build_social():
    """1200 x 630 link preview. DESIGN.md 9.7: lockup, headline, studio crop."""
    print("social/")
    social_card("og-card-1200x630.png", "home-light.png", (40, 50, 1000, 690),
                "Your office, in view.",
                "Talk to Mia. See your AI team work on your own computer.",
                "right:0;top:95px;width:660px;-webkit-mask-image:radial-gradient(420px 330px at 55% 52%,#000 60%,transparent 100%)")


def build_social_whatsapp():
    """The /whatsapp link preview (DESIGN.md 9.7, 9.24): the main card's look,
    with Kelly's WhatsApp suggestion open on the real Needs you board. No
    WhatsApp logo or green."""
    print("social/ whatsapp")
    social_card("og-card-whatsapp.png", "whatsapp.png", (1040, 64, 1430, 392),
                "Your team reads WhatsApp too.",
                "Your team reads new chats and suggests replies. You send them.",
                "right:56px;top:50%;width:540px;transform:translateY(-50%);border-radius:18px;"
                "box-shadow:0 0 0 1px rgba(30,27,46,.08),0 24px 60px -24px rgba(30,27,46,.35)")


def build_guide_pdf():
    print("brand-guide.pdf")
    guide = out("brand-guide.html")
    chrome(f"file://{guide}", out("brand-guide.pdf"), 0, 0, pdf=True)


if __name__ == "__main__":
    steps = {"logos": build_logos, "app-icon": build_app_icon, "web": build_web,
             "colors": build_colors, "social": build_social, "social-whatsapp": build_social_whatsapp,
             "guide": build_guide_pdf}
    for name in (sys.argv[1:] or steps):
        steps[name]()
    print("done")
