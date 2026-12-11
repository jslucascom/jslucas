import sys
from xml.sax.saxutils import escape as e

W = 1512
X0 = 96
INK, LINEN, PEBBLE, FLINT, GRAPHITE, CARBON = "#0A0A0A", "#F4E9E0", "#9C9796", "#55504D", "#2A2A2A", "#121212"
IVORY = GREY = LINEN  # Ivory, CS Ivory and Grey were retired for Linen
LINEN_LIGHT = "#F9F3EE"
out = []
defs = []
y = 0


def text(x, y, s, fam, size, fill=IVORY, weight=400, style="normal", ls=None, caps=False, id=None):
    a = f' id="{id}"' if id else ""
    l = f' letter-spacing="{ls}"' if ls else ""
    st = f' font-style="{style}"' if style != "normal" else ""
    out.append(f'<text{a} y="{y}" fill="{fill}" font-family="{fam}" font-size="{size}" font-weight="{weight}"{st}{l}><tspan x="{x}">{e(s.upper() if caps else s)}</tspan></text>')


def overline(x, y, s, fill=PEBBLE):
    text(x, y, s, "General Sans", 12, fill, 600, "normal", "0.96", True)


def section(title, num):
    global y
    y += 96
    out.append(f'<g id="section-{title.lower().replace(" ", "-")}">')
    overline(X0, y, f"{num:02d}", PEBBLE)
    text(X0 + 40, y, title, "General Sans", 12, IVORY, 600, "normal", "0.96", True)
    out.append(f'<rect x="{X0}" y="{y + 12}" width="{W - 2 * X0}" height="1" fill="{FLINT}"/>')
    y += 56


def end():
    out.append("</g>")


# Header
y = 136
out.append('<g id="header">')
overline(X0, y, "Jslucas — Style guide")
y += 96
out.append(f'<text y="{y}" fill="{IVORY}" font-size="88" font-weight="400"><tspan x="{X0}" font-family="IvyPresto Display">Style </tspan><tspan font-family="IvyPresto Display" font-style="italic" font-weight="700">guide.</tspan></text>')
y += 48
text(X0, y, "Colours, type and components from the live site. Sizes are at the 1512px desktop frame, where 1 vw() unit = 1px.", "General Sans", 16, GREY)
end()

# Colours
section("Colour", 1)
neutrals = [("Ink Black", "$off-black", "#0A0A0A"), ("Carbon", "$carbon", "#121212"), ("Off Black 1", "$off-black-1", "#111111"),
            ("Graphite", "$graphite", "#2A2A2A"), ("Flint", "$dark-grey", "#55504D"),
            ("Pebble", "$pebble", "#9C9796"), ("Linen", "$linen", "#F4E9E0")]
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
        text(round(cx, 1), cy + 146, name, "General Sans", 16, IVORY)
        text(round(cx, 1), cy + 166, f"{hexv}  ·  {var}", "General Sans", 12, PEBBLE)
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
    text(round(gx, 1), gy + 128, n.replace("-", " ").title(), "General Sans", 16, IVORY)
    text(round(gx, 1), gy + 148, f"{a} → {b}", "General Sans", 12, PEBBLE)
    out.append("</g>")
out.append("</g>")
y += 3 * 168
end()

# Typography
section("Typography", 2)
fams = [("IvyPresto Display", "Serif · H1 Jumbo, H1, H2, italic emphasis · Adobe Fonts", "IvyPresto Display", "normal", 400),
        ("General Sans", "Sans · body, H4/H5, nav, tags, overlines, buttons", "General Sans", "normal", 500),
        ("SFC Steal Deal", "Display · the “Hire a” badge only", "SFC Steal Deal", "normal", 400)]
fw = (W - 2 * X0 - 2 * 16) / 3
out.append('<g id="typefaces">')
for i, (n, d, fam, st, wt) in enumerate(fams):
    fx = round(X0 + i * (fw + 16), 1)
    out.append(f'<g id="typeface-{n.lower().replace(" ", "-")}"><rect x="{fx}" y="{y}" width="{fw:.1f}" height="200" rx="12" fill="{CARBON}" stroke="{GRAPHITE}"/>')
    text(fx + 24, y + 96, "Aa", fam, 72, LINEN, wt, st)
    text(fx + 24, y + 148, n, "General Sans", 18, IVORY)
    text(fx + 24, y + 172, d, "General Sans", 12, PEBBLE)
    out.append("</g>")
out.append("</g>")
y += 248

styles = [
    ("H1 Jumbo", "IvyPresto Display · 160 / 110% · .h1-jumbo", "Product Designer", "IvyPresto Display", 160, 400, "normal", None, False, 184),
    ("H1", "IvyPresto Display · 64 / 120% · <em> Bold Italic", None, None, 64, 400, "normal", None, False, 92),
    ("H2", "IvyPresto Display · 48 / 120%", "Browse work by skill.", "IvyPresto Display", 48, 400, "normal", None, False, 76),
    ("H4 · Lead", "General Sans Medium · 24 / 160%", "8 global brands. One design system.", "General Sans", 24, 500, "normal", None, False, 40),
    ("H5", "General Sans Semibold · 20 / 160%", "Fiskars — Design system", "General Sans", 20, 600, "normal", None, False, 36),
    ("Paragraph / MD", "General Sans · 16 / 160%", "My solution is simple: understand people first, then design for them.", "General Sans", 16, 400, "normal", None, False, 32),
    ("Paragraph / SM", "General Sans · 14 / 160%", "My solution is simple: understand people first, then design for them.", "General Sans", 14, 400, "normal", None, False, 30),
    ("Paragraph / XS", "General Sans · 12 / 160%", "My solution is simple: understand people first, then design for them.", "General Sans", 12, 400, "normal", None, False, 28),
    ("Nav", "General Sans Semibold · 12 / 100%", "Let’s connect", "General Sans", 12, 600, "normal", None, False, 28),
    ("Tag", "General Sans Medium · 14 / 100%", "Design Systems", "General Sans", 14, 500, "normal", None, False, 28),
    ("Overline / SM", "General Sans Semibold · 12 / 180% · caps · +8%", "Case study", "General Sans", 12, 600, "normal", "0.96", True, 30),
]
out.append('<g id="type-scale">')
for name, spec, sample, fam, size, wt, st, ls, caps, h in styles:
    gid = name.split(" ·")[0].lower().replace(" / ", "-").replace(" ", "-")
    out.append(f'<g id="type-{gid}">')
    base = y + h
    text(X0, y + 14, name, "General Sans", 12, IVORY, 600, "normal", "0.96", True)
    text(X0, y + 34, spec, "General Sans", 12, PEBBLE)
    sx = 456
    if sample is None:
        out.append(f'<text y="{base - 10}" fill="{IVORY}" font-size="64" font-weight="400"><tspan x="{sx}" font-family="IvyPresto Display" font-weight="100">from </tspan><tspan font-family="IvyPresto Display" font-style="italic" font-weight="700">intrigued</tspan><tspan font-family="IvyPresto Display" font-weight="100"> to </tspan><tspan font-family="IvyPresto Display" font-style="italic" font-weight="700">invested?</tspan></text>')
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
        text(round(px + 30, 1), y + 21, n, "General Sans", 14, LINEN if picked else PEBBLE, 500)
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
for i, (lab, fill, op) in enumerate([("Default", LINEN, 1), ("Hover", LINEN_LIGHT, 1), ("Disabled", LINEN, .45)]):
    bx = X0 + i * 176 if i else X0
    if i:
        bx = X0 + 456 + (i - 1) * 176
    out.append(f'<g id="button-{lab.lower()}" opacity="{op}"><rect x="{bx}" y="{y}" width="147" height="40" rx="4" fill="{fill}"/>')
    text(bx + 24, y + 24.2, "Send message", "General Sans", 12, INK, 600)
    out.append("</g>")
    text(bx, y + 64, lab, "General Sans", 12, PEBBLE)
out.append("</g>")
y += 104

overline(X0, y, "Text field  (1px Flint, 8 radius, 12 / 16 padding, General Sans 18 · focus: 3px teal ring, 2 offset)")
y += 20
out.append('<g id="text-field">')
text(X0, y + 14, "Name", "General Sans", 12, IVORY, 600)
out.append(f'<rect x="{X0 + .5}" y="{y + 26.5}" width="369" height="52" rx="7.5" stroke="{FLINT}"/>')
text(X0 + 17, y + 59, "Jason Lucas", "General Sans", 18, IVORY)
text(X0 + 410, y + 14, "Email · hover", "General Sans", 12, IVORY, 600)
out.append(f'<rect x="{X0 + 410.5}" y="{y + 26.5}" width="369" height="52" rx="7.5" stroke="{IVORY}"/>')
text(X0 + 820, y + 14, "Message · focus", "General Sans", 12, IVORY, 600)
out.append(f'<rect x="{X0 + 820.5}" y="{y + 26.5}" width="369" height="52" rx="7.5" stroke="{FLINT}"/>')
out.append(f'<rect x="{X0 + 818 - 1.5}" y="{y + 26 - 3.5}" width="{370 + 7}" height="{53 + 7}" rx="11.5" stroke="#0BADBF" stroke-width="3"/>')
out.append("</g>")
y += 112

overline(X0, y, "Link")
y += 28
out.append('<g id="link">')
text(X0, y, "You can ", "General Sans", 14, GREY)
text(X0 + 53.4, y, "download my CV", "General Sans", 14, LINEN)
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
