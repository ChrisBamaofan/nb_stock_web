# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import shutil
import os

src_candidates = [
    Path(os.environ.get("LOCALAPPDATA", "")) / "Temp/cursor/screenshots/desk-full.png",
    Path(r"C:\Users\zhaohaojie\AppData\Local\Temp\cursor\screenshots\desk-full.png"),
]
out = Path(__file__).resolve().parent
src = next((p for p in src_candidates if p.exists()), None)
if not src:
    raise SystemExit("desk-full.png not found")

shutil.copy2(src, out / "01_full.png")
im = Image.open(out / "01_full.png").convert("RGB")
w, h = im.size
print("size", w, h)


def crop(name, box):
    c = im.crop(box)
    c.save(out / name, quality=92)
    print(name, c.size)

# 按 2880x1620 全页截图实测比例裁切
crop("02_tunnel.png", (0, int(h * 0.075), w, int(h * 0.155)))          # 时光隧道条
crop("03_metrics.png", (0, int(h * 0.155), w, int(h * 0.30)))           # 账户卡片+收益率
crop("04_pool.png", (0, int(h * 0.30), int(w * 0.515), int(h * 0.78))) # 左：池+按钮+意向
crop("05_monitor.png", (int(w * 0.50), int(h * 0.30), w, int(h * 0.52)))
crop("06_equity.png", (int(w * 0.50), int(h * 0.51), w, int(h * 0.72)))
crop("07_fills.png", (0, int(h * 0.76), w, h))

ann = im.copy()
draw = ImageDraw.Draw(ann)
try:
    font = ImageFont.truetype("msyh.ttc", 20)
except Exception:
    font = ImageFont.load_default()

boxes = [
    ((20, int(h * 0.078), w - 20, int(h * 0.152)), "1 时光隧道"),
    ((20, int(h * 0.155), w - 20, int(h * 0.295)), "2 账户概览"),
    ((20, int(h * 0.300), int(w * 0.505), int(h * 0.755)), "3 选股与买入"),
    ((int(w * 0.510), int(h * 0.300), w - 20, int(h * 0.510)), "4 持仓与卖出"),
    ((int(w * 0.510), int(h * 0.515), w - 20, int(h * 0.720)), "5 权益曲线"),
    ((20, int(h * 0.760), w - 20, h - 20), "6 成交记录"),
]
for (x1, y1, x2, y2), label in boxes:
    draw.rectangle([x1, y1, x2, y2], outline=(180, 60, 40), width=4)
    tw = 170
    draw.rectangle([x1, y1, x1 + tw, y1 + 30], fill=(180, 60, 40))
    draw.text((x1 + 10, y1 + 5), label, fill=(255, 255, 255), font=font)

ann.save(out / "01_full_annotated.png", quality=92)
print("done")
