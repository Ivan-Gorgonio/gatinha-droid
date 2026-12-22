"""Dependency-free PNG icons: cat silhouette and pulse whisker. Reproducible."""
from pathlib import Path
import math
import struct
import zlib

OUT = Path(__file__).resolve().parent.parent / 'public' / 'icons'

def icon(size, maskable=False):
    scale = size / 100
    pixels = bytearray(bytes((21, 46, 67)) * size * size)
    def paint(x, y, color):
        if 0 <= x < size and 0 <= y < size:
            start = (y * size + x) * 3
            pixels[start:start + 3] = bytes(color)
    def polygon(points, color):
        pts = [(x * scale, y * scale) for x, y in points]
        for y in range(size):
            xs = []
            for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
                if (y1 <= y + .5 < y2) or (y2 <= y + .5 < y1):
                    xs.append(x1 + (y + .5 - y1) * (x2 - x1) / (y2 - y1))
            xs.sort()
            for a, b in zip(xs[::2], xs[1::2]):
                for x in range(max(0, math.ceil(a)), min(size, math.ceil(b))):
                    paint(x, y, color)
    def line(points, width, color):
        for (x1, y1), (x2, y2) in zip(points, points[1:]):
            x1 *= scale; y1 *= scale; x2 *= scale; y2 *= scale
            radius = width * scale / 2
            for y in range(max(0, int(min(y1,y2)-radius-1)), min(size,int(max(y1,y2)+radius+2))):
                for x in range(max(0,int(min(x1,x2)-radius-1)),min(size,int(max(x1,x2)+radius+2))):
                    t = max(0, min(1, ((x-x1)*(x2-x1)+(y-y1)*(y2-y1))/((x2-x1)**2+(y2-y1)**2 or 1)))
                    if math.hypot(x-(x1+t*(x2-x1)),y-(y1+t*(y2-y1))) <= radius:
                        paint(x,y,color)
    cat = [(25,48),(24,23),(43,36),(57,36),(76,23),(75,48),(78,59),(75,69),(67,76),(55,80),(45,80),(33,76),(25,69),(22,59),(25,48)]
    line(cat, 3, (218,237,249))
    line([(15,59),(32,59),(38,52),(45,70),(52,45),(59,59),(85,59)],2.4,(128,187,231))
    polygon([(37,43),(42,43),(42,47),(37,47)],(218,237,249))
    polygon([(58,43),(63,43),(63,47),(58,47)],(218,237,249))
    raw = b''.join(b'\x00' + pixels[y*size*3:(y+1)*size*3] for y in range(size))
    def chunk(kind, data):
        return struct.pack('>I',len(data)) + kind + data + struct.pack('>I',zlib.crc32(kind+data))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0)) + chunk(b'IDAT',zlib.compress(raw,9)) + chunk(b'IEND',b'')

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (180,192,512):
        (OUT / f'icon-{size}.png').write_bytes(icon(size))
    (OUT / 'icon-maskable-512.png').write_bytes(icon(512,True))
    print('Ícones PNG gerados em public/icons.')
