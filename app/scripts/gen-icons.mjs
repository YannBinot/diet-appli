// Génère les icônes PNG de la PWA (sans dépendance) : fond vert, anneau blanc + feuille.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size, maskable) {
  const bg = [22, 163, 74];
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const c = size / 2;
  const scale = maskable ? 0.62 : 0.8; // zone sûre pour maskable
  const rOut = (size / 2) * scale, rIn = rOut * 0.72;
  const corner = maskable ? 0 : size * 0.22;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = y * (size * 4 + 1) + 1 + x * 4;
      // coins arrondis (non maskable)
      let inside = true;
      if (corner) {
        const dx = Math.max(corner - x, x - (size - 1 - corner), 0);
        const dy = Math.max(corner - y, y - (size - 1 - corner), 0);
        inside = dx * dx + dy * dy <= corner * corner;
      }
      if (!inside) { raw[i + 3] = 0; continue; }
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const ang = Math.atan2(y + 0.5 - c, x + 0.5 - c);
      // anneau ouvert (3/4) façon jauge
      const ring = d <= rOut && d >= rIn && !(ang > -Math.PI / 2 && ang < 0);
      // feuille au centre : intersection de deux disques
      const lr = rIn * 0.75, off = lr * 0.55;
      const lx = x + 0.5 - c, ly = y + 0.5 - c;
      const u = (lx + ly) / Math.SQRT2, v = (lx - ly) / Math.SQRT2;
      const leaf = Math.hypot(u, v - off) < lr && Math.hypot(u, v + off) < lr;
      const white = ring || leaf;
      raw[i] = white ? 255 : bg[0];
      raw[i + 1] = white ? 255 : bg[1];
      raw[i + 2] = white ? 255 : bg[2];
      raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [name, size, m] of [
  ['icon-192.png', 192, false], ['icon-512.png', 512, false],
  ['maskable-512.png', 512, true], ['apple-touch-icon.png', 180, true], ['favicon-64.png', 64, false],
]) {
  writeFileSync(join(out, name), png(size, m));
  console.log('écrit', name);
}
