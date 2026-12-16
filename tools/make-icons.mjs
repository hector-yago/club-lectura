// Genera icons/ (SVG y PNG) sin dependencias: libro abierto blanco sobre fondo índigo.
// Uso: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x5b, 0x5b, 0xd6];
const FG = [0xff, 0xff, 0xff];
// Libro en cuadrícula 100×100: dos páginas (polígonos) con el lomo en x = 50.
const PAGES = [
  [[14, 30], [46, 36], [46, 74], [14, 68]],
  [[54, 36], [86, 30], [86, 68], [54, 74]],
];

const inside = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

// scale < 1 encoge el libro (zona segura de los iconos «maskable»); rounded redondea el fondo.
function render(size, { rounded, scale }) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const SS = 3;
  const r = size * 0.22;
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let bg = 0;
      let fg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS;
          const y = py + (sy + 0.5) / SS;
          let inBg = true;
          if (rounded) {
            const cx = Math.min(Math.max(x, r), size - r);
            const cy = Math.min(Math.max(y, r), size - r);
            inBg = (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
          }
          if (!inBg) continue;
          bg++;
          const gx = ((x / size - 0.5) / scale + 0.5) * 100;
          const gy = ((y / size - 0.5) / scale + 0.5) * 100;
          if (PAGES.some((p) => inside(p, gx, gy))) fg++;
        }
      }
      const n = SS * SS;
      const o = py * (size * 4 + 1) + 1 + px * 4;
      for (let k = 0; k < 3; k++) raw[o + k] = bg ? Math.round((BG[k] * (bg - fg) + FG[k] * fg) / bg) : 0;
      raw[o + 3] = Math.round((255 * bg) / n);
    }
  }
  return png(size, raw);
}

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // profundidad
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="${hex(BG)}"/>${PAGES.map((p) => `<polygon points="${p.map((q) => q.join(',')).join(' ')}" fill="#fff"/>`).join('')}</svg>\n`;

const dir = new URL('../icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('icon.svg', dir), svg);
writeFileSync(new URL('icon-192.png', dir), render(192, { rounded: true, scale: 1 }));
writeFileSync(new URL('icon-512.png', dir), render(512, { rounded: true, scale: 1 }));
writeFileSync(new URL('icon-maskable-512.png', dir), render(512, { rounded: false, scale: 0.7 }));
writeFileSync(new URL('apple-touch-icon.png', dir), render(180, { rounded: false, scale: 0.85 }));
console.log('Iconos generados en icons/');
