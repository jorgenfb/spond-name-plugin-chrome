#!/usr/bin/env python3
"""Create simple icon PNGs using raw bytes (no PIL dependency)."""
import struct
import zlib
import os

def create_png(width, height, r, g, b):
    """Create a minimal solid-color PNG."""
    def write_chunk(chunk_type, data):
        chunk = chunk_type + data
        return struct.pack('>I', len(data)) + chunk + struct.pack('>I', zlib.crc32(chunk) & 0xffffffff)
    
    # PNG signature
    sig = b'\x89PNG\r\n\x1a\n'
    # IHDR
    ihdr = write_chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
    # IDAT - create simple gradient
    raw = b''
    for y in range(height):
        raw += b'\x00'  # filter byte
        for x in range(width):
            # Create a circular gradient
            cx, cy = width / 2, height / 2
            dist = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            max_dist = (cx ** 2 + cy ** 2) ** 0.5
            t = min(1.0, dist / max_dist)
            # Gradient from teal to dark
            pr = int(r * (1 - t * 0.8))
            pg = int(g * (1 - t * 0.6))
            pb = int(b * (1 - t * 0.5))
            raw += struct.pack('BBB', pr, pg, pb)
    idat = write_chunk(b'IDAT', zlib.compress(raw))
    iend = write_chunk(b'IEND', b'')
    return sig + ihdr + idat + iend

dst = '/home/jorgen/projects/spond-name-plugin-chrome/icons'
os.makedirs(dst, exist_ok=True)

for size in [16, 48, 128]:
    data = create_png(size, size, 20, 184, 166)  # teal color
    path = os.path.join(dst, f'icon{size}.png')
    with open(path, 'wb') as f:
        f.write(data)
    print(f'Created {path} ({len(data)} bytes)')

print('Done!')
