"""Build the PWA icons from the original title art using the Python stdlib."""

import struct
import zlib
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "work/assets/content/title/title2_logo.png"
OUTPUT = ROOT / "webapp/public/icons"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
# Crop the title wordmark and crest out of the 640x1136 splash screen.
LEFT, TOP, RIGHT, BOTTOM = 54, 65, 586, 345


def paeth(left, above, diagonal):
    estimate = left + above - diagonal
    return min((left, above, diagonal), key=lambda value: abs(estimate - value))


def read_title():
    png = SOURCE.read_bytes()
    if not png.startswith(PNG_SIGNATURE):
        raise ValueError(f"Expected a PNG at {SOURCE}")

    offset = len(PNG_SIGNATURE)
    compressed = bytearray()
    while offset < len(png):
        length, kind = struct.unpack_from(">I4s", png, offset)
        data = png[offset + 8:offset + 8 + length]
        offset += length + 12
        if kind == b"IHDR":
            width, height, depth, color, comp, filt, interlace = struct.unpack(">IIBBBBB", data)
            if (width, height, depth, color, comp, filt, interlace) != (640, 1136, 8, 6, 0, 0, 0):
                raise ValueError("Expected the original 640x1136 non-interlaced RGBA title PNG")
        elif kind == b"IDAT":
            compressed.extend(data)

    raw = zlib.decompress(compressed)
    stride = width * 4
    previous = bytearray(stride)
    crop = []
    for y in range(BOTTOM):
        start = y * (stride + 1)
        filter_type = raw[start]
        row = bytearray(raw[start + 1:start + 1 + stride])
        if filter_type > 4:
            raise ValueError(f"Unsupported PNG filter {filter_type}")
        if filter_type:
            for i, value in enumerate(row):
                left = row[i - 4] if i >= 4 else 0
                above = previous[i]
                if filter_type == 1:
                    predictor = left
                elif filter_type == 2:
                    predictor = above
                elif filter_type == 3:
                    predictor = (left + above) // 2
                else:
                    predictor = paeth(left, above, previous[i - 4] if i >= 4 else 0)
                row[i] = (value + predictor) & 255
        if y >= TOP:
            crop.append(row[LEFT * 4:RIGHT * 4])
        previous = row
    return crop


def chunk(kind, data):
    checksum = zlib.crc32(kind + data)
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", checksum)


def write_icon(title, filename, size, logo_fraction):
    width, height = RIGHT - LEFT, BOTTOM - TOP
    logo_width = round(size * logo_fraction)
    logo_height = round(logo_width * height / width)
    x_offset = (size - logo_width) // 2
    y_offset = (size - logo_height) // 2
    stride = 1 + size * 3  # PNG filter byte followed by opaque RGB pixels.
    pixels = bytearray(size * stride)
    for y in range(logo_height):
        y0, y1 = y * height // logo_height, (y + 1) * height // logo_height
        for x in range(logo_width):
            x0, x1 = x * width // logo_width, (x + 1) * width // logo_width
            rgb = [0.0, 0.0, 0.0]
            for sy in range(y0, y1):
                for sx in range(x0, x1):
                    r, g, b, alpha = title[sy][sx * 4:sx * 4 + 4]
                    edge_distance = min(sx, width - 1 - sx, sy, height - 1 - sy)
                    opacity = min(1, edge_distance / 24) * alpha / 255
                    rgb[0] += r * opacity
                    rgb[1] += g * opacity
                    rgb[2] += b * opacity
            count = (x1 - x0) * (y1 - y0)
            start = (y + y_offset) * stride + 1 + (x + x_offset) * 3
            pixels[start:start + 3] = bytes(round(channel / count) for channel in rgb)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    (OUTPUT / filename).write_bytes(
        PNG_SIGNATURE + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b"")
    )


def main():
    title = read_title()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_icon(title, "icon-192.png", 192, 0.90)
    write_icon(title, "icon-512.png", 512, 0.90)
    # The entire crop fits inside the maskable safe circle (radius 40%).
    write_icon(title, "maskable-512.png", 512, 0.68)
    print(f"Wrote PWA icons to {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
