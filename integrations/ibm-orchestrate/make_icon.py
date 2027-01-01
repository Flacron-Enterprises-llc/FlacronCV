"""Builds icon.svg (96x96 SVG with an embedded PNG on white, the format the Lead/AR packages used).

    python -I make_icon.py <square-logo.png> icon.svg
"""
import base64, io, sys
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA").resize((192, 192), Image.LANCZOS)
bg = Image.new("RGBA", im.size, (255, 255, 255, 255)); bg.alpha_composite(im)
buf = io.BytesIO(); bg.convert("RGB").save(buf, "PNG", optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode()
open(out, "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" fill="#ffffff"/><image width="96" height="96" xlink:href="data:image/png;base64,{b64}"/></svg>')
print("wrote", out)
