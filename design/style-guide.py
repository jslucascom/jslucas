import sys
from xml.sax.saxutils import escape as e

W = 1512
X0 = 96
INK, LINEN, IVORY, PEBBLE, FLINT, GREY, GRAPHITE, CARBON = "#0A0A0A", "#F4E9E0", "#F2EBE3", "#9C9796", "#55504D", "#BBBDB7", "#2A2A2A", "#121212"
out = []
defs = []
y = 0


def text(x, y, s, fam, size, fill=IVORY, weight=400, style="normal", ls=None, caps=False, id=None):
    a = f' id="{id}"' if id else ""
    l = f' letter-spacing="{ls}"' if ls else ""
    st = f' font-style="{style}"' if style != "normal" else ""
    out.append(f'<text{a} y="{y}" fill="{fill}" font-family="{fam}" font-size="{size}" font-weight="{weight}"{st}{l}><tspan x="{x}">{e(s.upper() if caps else s)}</tspan></text>')


def overline(x, y, s, fill=PEBBLE):
    text(x, y, s, "Roboto Flex", 12, fill, 900, "italic", "0.96", True)


def section(title, num):
    global y
    y += 96
    out.append(f'<g id="section-{title.lower().replace(" ", "-")}">')
    overline(X0, y, f"{num:02d}", PEBBLE)
    text(X0 + 40, y, title, "Roboto Flex", 12, IVORY, 900, "italic", "0.96", True)
    out.append(f'<rect x="{X0}" y="{y + 12}" width="{W - 2 * X0}" height="1" fill="{FLINT}"/>')
    y += 56


def end():
    out.append("</g>")


# Header
y = 136
out.append('<g id="header">')
overline(X0, y, "Jslucas — Style guide")
y += 96
out.append(f'<text y="{y}" fill="{IVORY}" font-size="88" font-weight="400"><tspan x="{X0}" font-family="NeoForma Sans">Style </tspan><tspan font-family="NeoForma Serif" font-style="italic">guide</tspan><tspan font-family="NeoForma Sans">.</tspan></text>')
y += 48
text(X0, y, "Colours, type and components from the live site. Sizes are at the 1512px desktop frame, where 1 vw() unit = 1px.", "ZT Nature Variable", 16, GREY)
end()

# Colours
section("Colour", 1)
neutrals = [("Ink Black", "$off-black", "#0A0A0A"), ("Carbon", "$carbon", "#121212"), ("Off Black 1", "$off-black-1", "#111111"),
            ("Graphite", "$graphite", "#2A2A2A"), ("Dark", "$dark", "#1C1B25"), ("Flint", "$dark-grey", "#55504D"),
            ("Pebble", "$pebble", "#9C9796"), ("Grey", "$grey", "#BBBDB7"), ("Linen", "$linen", "#F4E9E0"),
            ("Ivory", "$ivory", "#F2EBE3"), ("CS Ivory", "$cs-ivory", "#F7F4ED")]
accents = [("User Experience", "$accent-ux-ui", "#DE5487"), ("User Interface", "$skill-user-interface", "#0BADBF"),
           ("Design Systems", "$accent-des-sys", "#F2911B"), ("Front-end", "$accent-front-end", "#B9BF04"),
           ("Branding", "$skill-branding", "#6F7DFF")]


def swatches(label, items, cols=6):
    global y
    overline(X0, y, label)
    y += 20
    gap = 16
    sw = (W - 2 * X0 - gap * (cols - 1)) / cols
    out.append(f'<g id="{label.lower().replace(" ", "-")}">')
    for i, (name, var, hexv) in enumerate(items):
        cx = X0 + (i % cols) * (sw + gap)
        cy = y + (i // cols) * 196
        out.append(f'<g id="swatch-{name.lower().replace(" ", "-")}">')
        out.append(f'<rect x="{cx:.1f}" y="{cy}" width="{sw:.1f}" height="120" rx="12" fill="{hexv}" stroke="{GRAPHITE}" stroke-width="1"/>')
        text(round(cx, 1), cy + 146, name, "NeoForma Sans", 16, IVORY)
        text(round(cx, 1), cy + 166, f"{hexv}  ·  {var}", "ZT Nature Variable", 12, PEBBLE)
        out.append("</g>")
    out.append("</g>")
    rows = (len(items) + cols - 1) // cols
    y += rows * 196 + 24


swatches("Neutrals", neutrals)
swatches("Skill accents", accents)

grads = [("yellow", "#E8B45A", "#C77A18"), ("taupe", "#CCAEA3", "#795B53"), ("navy", "#315E78", "#143952"), ("purple", "#B3A0D4", "#60478F"),
         ("rose", "#DEB0B2", "#A96872"), ("green", "#4D5544", "#20261D"), ("pink", "#D79DB8", "#914C72"), ("blue", "#84A1AE", "#345C70"),
         ("orange", "#DD986E", "#A94D25"), ("sandstone", "#BFB4B0", "#70605C"), ("charcoal", "#383838", "#141414"), ("pebble", "#B4B2B1", "#9E9994"),
         ("salmon", "#C6605D", "#782629"), ("plum", "#BB88BF", "#6A2F6F"), ("dark-teal", "#224848", "#010505")]
overline(X0, y, "Thumbnail gradients  ·  120.55°  ·  start → end")
y += 20
cols, gap = 5, 16
gw = (W - 2 * X0 - gap * (cols - 1)) / cols
out.append('<g id="thumbnail-gradients">')
for i, (n, a, b) in enumerate(grads):
    gx = X0 + (i % cols) * (gw + gap)
    gy = y + (i // cols) * 168
    defs.append(f'<linearGradient id="g-{n}" x1="0" y1="0" x2="1" y2="0.6"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>')
    out.append(f'<g id="gradient-{n}"><rect x="{gx:.1f}" y="{gy}" width="{gw:.1f}" height="104" rx="12" fill="url(#g-{n})"/>')
    text(round(gx, 1), gy + 128, n.replace("-", " ").title(), "NeoForma Sans", 16, IVORY)
    text(round(gx, 1), gy + 148, f"{a} → {b}", "ZT Nature Variable", 12, PEBBLE)
    out.append("</g>")
out.append("</g>")
y += 3 * 168
end()

# Typography
section("Typography", 2)
fams = [("NeoForma Sans", "Display sans · headings, pills", "NeoForma Sans", "normal", 400),
        ("NeoForma Serif", "Display serif · titles, italic emphasis", "NeoForma Serif", "italic", 400),
        ("ZT Nature", "Body copy · paragraphs, inputs", "ZT Nature Variable", "normal", 400),
        ("Roboto Flex", "UI · labels, overlines, buttons", "Roboto Flex", "italic", 900)]
fw = (W - 2 * X0 - 3 * 16) / 4
out.append('<g id="typefaces">')
for i, (n, d, fam, st, wt) in enumerate(fams):
    fx = round(X0 + i * (fw + 16), 1)
    out.append(f'<g id="typeface-{n.lower().replace(" ", "-")}"><rect x="{fx}" y="{y}" width="{fw:.1f}" height="200" rx="12" fill="{CARBON}" stroke="{GRAPHITE}"/>')
    text(fx + 24, y + 96, "Aa", fam, 72, LINEN, wt, st)
    text(fx + 24, y + 148, n, "NeoForma Sans", 18, IVORY)
    text(fx + 24, y + 172, d, "ZT Nature Variable", 12, PEBBLE)
    out.append("</g>")
out.append("</g>")
y += 248

styles = [
    ("H1 / Display", "NeoForma Sans Italic · 164 / 110%", "Intrigued", "NeoForma Sans", 164, 400, "italic", None, False, 184),
    ("H2", "NeoForma Sans · 64 / 140% · <i> NeoForma Serif Italic", None, None, 64, 400, "normal", None, False, 92),
    ("Title · H1/Serif LG", "NeoForma Serif · 52 / 140%", "Selected case studies", "NeoForma Serif", 52, 400, "normal", None, False, 80),
    ("Lead · H4/Sans LG", "NeoForma Sans · 20 / 180%", "Turning complex products into calm, usable systems.", "NeoForma Sans", 20, 400, "normal", None, False, 36),
    ("Subhead", "NeoForma Sans · 20 / 160% · +4%", "Product design, design systems and front-end", "NeoForma Sans", 20, 400, "normal", "0.8", False, 36),
    ("H4", "NeoForma Sans · 20 / 100% · +0.8", "Fiskars — Design system", "NeoForma Sans", 20, 400, "normal", "0.8", False, 36),
    ("Paragraph", "ZT Nature · 18", "My solution is simple: understand people first, then design for them.", "ZT Nature Variable", 18, 400, "normal", None, False, 36),
    ("Body · Paragraph", "ZT Nature · 16 / 180%", "My solution is simple: understand people first, then design for them.", "ZT Nature Variable", 16, 400, "normal", None, False, 32),
    ("Body SM · Paragraph small", "ZT Nature · 14 / 180%", "My solution is simple: understand people first, then design for them.", "ZT Nature Variable", 14, 400, "normal", None, False, 30),
    ("H3 · Label", "Roboto Flex Black · 14 · caps · +1", "Recent work", "Roboto Flex", 14, 900, "normal", "1", True, 30),
    ("Overline / SM", "Roboto Flex Black Italic · 12 / 180% · caps · +8%", "Case study", "Roboto Flex", 12, 900, "italic", "0.96", True, 30),
]
out.append('<g id="type-scale">')
for name, spec, sample, fam, size, wt, st, ls, caps, h in styles:
    gid = name.split(" ·")[0].lower().replace(" / ", "-").replace(" ", "-")
    out.append(f'<g id="type-{gid}">')
    base = y + h
    text(X0, y + 14, name, "Roboto Flex", 12, IVORY, 900, "italic", "0.96", True)
    text(X0, y + 34, spec, "ZT Nature Variable", 12, PEBBLE)
    sx = 456
    if sample is None:
        out.append(f'<text y="{base - 10}" fill="{IVORY}" font-size="64" font-weight="400"><tspan x="{sx}" font-family="NeoForma Sans">Let’s </tspan><tspan font-family="NeoForma Serif" font-style="italic">talk</tspan><tspan font-family="NeoForma Sans">.</tspan></text>')
    else:
        text(sx, base - (28 if size > 100 else 6 if size < 60 else 10), sample, fam, size, IVORY, wt, st, ls, caps)
    out.append(f'<rect x="{X0}" y="{base + 20}" width="{W - 2 * X0}" height="1" fill="{GRAPHITE}"/>')
    out.append("</g>")
    y = base + 48
out.append("</g>")
end()

# Components
section("Components", 3)
pill_w = {"All": 15.5, "User Experience": 105, "User Interface": 88.8, "Design Systems": 102.9, "Front-end Development": 151.2, "Branding": 57.5}
pill_c = {"All": LINEN, "User Experience": "#DE5487", "User Interface": "#0BADBF", "Design Systems": "#F2911B", "Front-end Development": "#B9BF04", "Branding": "#6F7DFF"}


def pills(label, picked):
    global y
    overline(X0, y, label)
    y += 20
    px = X0
    out.append(f'<g id="skill-pills-{"picked" if picked else "default"}">')
    for n, tw in pill_w.items():
        w = round(8 + 16 + 6 + tw + 12, 1)
        out.append(f'<g id="pill-{n.lower().replace(" ", "-")}">')
        out.append(f'<rect x="{px + .25:.2f}" y="{y + .25}" width="{w - .5:.1f}" height="31.5" rx="15.75" fill="{CARBON}" stroke="{PEBBLE if picked else GRAPHITE}" stroke-width=".5"/>')
        out.append(f'<circle cx="{px + 16:.1f}" cy="{y + 16}" r="8" fill="{pill_c[n]}"/>')
        text(round(px + 30, 1), y + 21, n, "NeoForma Sans", 14, LINEN if picked else PEBBLE)
        out.append("</g>")
        px += w + 8
    out.append("</g>")
    y += 72


pills("Skill pill · default", False)
pills("Skill pill · picked / hover", True)

overline(X0, y, "Button · on dark  (40 tall, 24 sides, 4 radius)")
overline(X0 + 456, y, "States")
y += 20
out.append('<g id="buttons">')
for i, (lab, fill, op) in enumerate([("Default", LINEN, 1), ("Hover", IVORY, 1), ("Disabled", LINEN, .45)]):
    bx = X0 + i * 176 if i else X0
    if i:
        bx = X0 + 456 + (i - 1) * 176
    out.append(f'<g id="button-{lab.lower()}" opacity="{op}"><rect x="{bx}" y="{y}" width="147" height="40" rx="4" fill="{fill}"/>')
    text(bx + 24, y + 24.2, "Send message", "Roboto Flex", 12, INK, 900, "italic", "0.24", True)
    out.append("</g>")
    text(bx, y + 64, lab, "ZT Nature Variable", 12, PEBBLE)
out.append("</g>")
y += 104

overline(X0, y, "Text field  (1px Flint, 12 radius, 12 / 16 padding, ZT Nature 18 · focus: 3px teal ring, 2 offset)")
y += 20
out.append('<g id="text-field">')
text(X0, y + 14, "Name", "Roboto Flex", 12, IVORY, 900, "italic", None, True)
out.append(f'<rect x="{X0 + .5}" y="{y + 26.5}" width="369" height="52" rx="11.5" stroke="{FLINT}"/>')
text(X0 + 17, y + 59, "Jason Lucas", "ZT Nature Variable", 18, IVORY)
text(X0 + 410, y + 14, "Email · hover", "Roboto Flex", 12, IVORY, 900, "italic", None, True)
out.append(f'<rect x="{X0 + 410.5}" y="{y + 26.5}" width="369" height="52" rx="11.5" stroke="{IVORY}"/>')
text(X0 + 820, y + 14, "Message · focus", "Roboto Flex", 12, IVORY, 900, "italic", None, True)
out.append(f'<rect x="{X0 + 820.5}" y="{y + 26.5}" width="369" height="52" rx="11.5" stroke="{FLINT}"/>')
out.append(f'<rect x="{X0 + 818 - 1.5}" y="{y + 26 - 3.5}" width="{370 + 7}" height="{53 + 7}" rx="15.5" stroke="#0BADBF" stroke-width="3"/>')
out.append("</g>")
y += 112

overline(X0, y, "Link")
y += 28
out.append('<g id="link">')
text(X0, y, "You can ", "ZT Nature Variable", 14, GREY)
text(X0 + 53.4, y, "download my CV", "ZT Nature Variable", 14, LINEN)
out.append(f'<rect x="{X0 + 53.4}" y="{y + 1.8}" width="107.9" height="1" fill="{LINEN}"/>')
out.append("</g>")
y += 24
end()

y += 96
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{y}" viewBox="0 0 {W} {y}" fill="none">',
       "<defs>" + "".join(defs) + "</defs>",
       f'<rect id="background" width="{W}" height="{y}" fill="{INK}"/>'] + out + ["</svg>"]
open(sys.argv[1], "w").write("\n".join(svg) + "\n")
print(y)
