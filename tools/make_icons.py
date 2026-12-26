#!/usr/bin/env python3
"""生成网球图标 PNG（深绿底 + 荧光网球 + 白色弧线）。"""
import math
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), "..", "icons")


def make(size, path):
    s = size * 4  # 超采样抗锯齿
    img = Image.new("RGB", (s, s), (20, 83, 45))
    d = ImageDraw.Draw(img)
    cx = cy = s / 2
    r = s * 0.36
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(163, 230, 53))
    # 两条白色弧线（网球缝线）
    for sign in (-1, 1):
        pts = []
        for i in range(101):
            t = -1 + 2 * i / 100
            x = cx + sign * r * (0.72 - 0.45 * (1 - t * t))
            y = cy + t * r * math.sqrt(max(0.0, 1 - 0.0)) * 0.98
            # 把点约束在球内
            dx, dy = x - cx, y - cy
            dist = math.hypot(dx, dy)
            if dist > r * 0.97:
                x = cx + dx / dist * r * 0.97
                y = cy + dy / dist * r * 0.97
            pts.append((x, y))
        d.line(pts, fill=(255, 255, 255), width=max(2, int(s * 0.035)))
    img.resize((size, size), Image.LANCZOS).save(path, "PNG")
    print("wrote", path)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    make(192, os.path.join(OUT, "icon-192.png"))
    make(512, os.path.join(OUT, "icon-512.png"))
    make(180, os.path.join(OUT, "apple-touch-icon.png"))
