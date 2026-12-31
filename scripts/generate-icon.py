"""Generate crisp multi-resolution BackupBuddy icons (assets/icon.png & assets/icon.ico)
using only the Python standard library (struct + zlib + math)."""

import math
import os
import struct
import zlib


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = clamp((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def mix(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def render_icon(size: int) -> bytes:
    """Render an RGBA image buffer for BackupBuddy: rounded dark-emerald badge
    with a friendly glowing chat-shield and 4-point AI sparkle."""
    raw = bytearray()
    aa = 1.6 / size

    for y in range(size):
        raw.append(0)  # PNG filter type: None
        ny = (y + 0.5) / size * 2.0 - 1.0  # -1..1
        for x in range(size):
            nx = (x + 0.5) / size * 2.0 - 1.0

            # Rounded square SDF (badge)
            bx = abs(nx) - 0.58
            by = abs(ny) - 0.58
            rx = max(bx, 0.0)
            ry = max(by, 0.0)
            d_badge = math.hypot(rx, ry) + min(max(bx, by), 0.0) - 0.30
            alpha_badge = 1.0 - smoothstep(-aa, aa, d_badge)

            if alpha_badge <= 0.001:
                raw.extend((0, 0, 0, 0))
                continue

            # Rich teal-to-emerald diagonal gradient
            grad = clamp((nx * 0.55 + ny * 0.65 + 1.0) * 0.5)
            r = mix(15.0, 12.0, grad)
            g = mix(118.0, 56.0, grad)
            b = mix(110.0, 74.0, grad)

            # Soft top-left radial glow
            d_glow = math.hypot(nx + 0.35, ny + 0.40)
            glow = math.exp(-d_glow * d_glow * 3.2) * 0.42
            r = mix(r, 94.0, glow)
            g = mix(g, 234.0, glow)
            b = mix(b, 195.0, glow)

            # Subtle inner rim highlight
            rim = math.exp(-((d_badge + 0.025) / 0.032) ** 2) * 0.28
            r = mix(r, 180.0, rim)
            g = mix(g, 255.0, rim)
            b = mix(b, 230.0, rim)

            # Friendly chat bubble body (centered slightly high)
            cx = nx
            cy = ny + 0.05
            cbx = abs(cx) - 0.26
            cby = abs(cy) - 0.16
            d_bubble = math.hypot(max(cbx, 0.0), max(cby, 0.0)) + min(max(cbx, cby), 0.0) - 0.20

            # Tail triangle (bottom-left)
            # Distance to small rounded triangle near (-0.28, 0.34)
            tx = cx + 0.25
            ty = cy - 0.31
            d_tail = math.hypot(tx * 1.05 + ty * 0.55, max(0.0, abs(ty) - 0.12)) - 0.09
            if tx > 0.08 or ty < -0.05:
                d_tail = max(d_tail, 0.04)

            d_chat = min(d_bubble, d_tail)
            mask_chat = 1.0 - smoothstep(-aa * 1.2, aa * 1.2, d_chat)

            # Four-point AI sparkle cut-out / teal emblem inside bubble
            sx = abs(cx)
            sy = abs(cy)
            # Superellipse star: (x/a)^0.5 + (y/a)^0.5 <= 1 approximation via distance
            star_val = (sx ** 0.58) + (sy ** 0.58)
            star_r = 0.22 ** 0.58
            mask_star = 1.0 - smoothstep(star_r - 0.04, star_r + 0.04, star_val)

            # Small companion sparkle dot top-right of bubble
            d_dot = math.hypot(nx - 0.42, ny + 0.38) - 0.075
            mask_dot = 1.0 - smoothstep(-aa * 1.2, aa * 1.2, d_dot)

            # Composite chat bubble (crisp warm white)
            r = mix(r, 240.0, mask_chat)
            g = mix(g, 253.0, mask_chat)
            b = mix(b, 248.0, mask_chat)

            # Composite teal sparkle inside bubble
            if mask_chat > 0.01 and mask_star > 0.01:
                sr = mix(16.0, 20.0, grad)
                sg = mix(168.0, 130.0, grad)
                sb = mix(132.0, 108.0, grad)
                amt = mask_chat * mask_star
                r = mix(r, sr, amt)
                g = mix(g, sg, amt)
                b = mix(b, sb, amt)

            # Composite small gold/mint accent dot
            r = mix(r, 110.0, mask_dot)
            g = mix(g, 242.0, mask_dot)
            b = mix(b, 198.0, mask_dot)

            raw.extend((
                int(clamp(r, 0, 255)),
                int(clamp(g, 0, 255)),
                int(clamp(b, 0, 255)),
                int(clamp(alpha_badge * 255.0, 0, 255)),
            ))

    return bytes(raw)


def encode_png(size: int, rgba_scanlines: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(rgba_scanlines, level=9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def write_ico(path: str, png_entries: list[tuple[int, bytes]]) -> None:
    count = len(png_entries)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + 16 * count
    directory = bytearray()
    payload = bytearray()

    for size, png_data in png_entries:
        w = 0 if size >= 256 else size
        h = 0 if size >= 256 else size
        directory.extend(struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(png_data), offset))
        payload.extend(png_data)
        offset += len(png_data)

    with open(path, "wb") as f:
        f.write(header)
        f.write(directory)
        f.write(payload)


def main() -> None:
    assets_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")
    os.makedirs(assets_dir, exist_ok=True)

    sizes = [16, 32, 48, 64, 128, 256]
    entries = []
    for s in sizes:
        scanlines = render_icon(s)
        png = encode_png(s, scanlines)
        entries.append((s, png))
        if s == 256:
            with open(os.path.join(assets_dir, "icon.png"), "wb") as f:
                f.write(png)

    write_ico(os.path.join(assets_dir, "icon.ico"), entries)
    print(f"Generated icon.png and icon.ico ({len(sizes)} sizes) in {assets_dir}")


if __name__ == "__main__":
    main()
