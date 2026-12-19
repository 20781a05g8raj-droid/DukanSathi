import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Minimal pure-Node PNG encoder for solid/geometric brand icons
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderBrandIconPng(size: number, maskable: boolean): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const pad = maskable ? size * 0.16 : size * 0.08;
  const inner = size - pad * 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Default forest green background (#14532D)
      let r = 20;
      let g = 83;
      let b = 45;
      const a = 255;

      const nx = (x - pad) / inner;
      const ny = (y - pad) / inner;

      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        // Golden shop awning at top (ny 0.12..0.28)
        if (ny >= 0.14 && ny <= 0.30 && nx >= 0.16 && nx <= 0.84) {
          r = 245;
          g = 158;
          b = 11;
        }
        // Cream ledger card body (ny 0.35..0.84)
        else if (ny >= 0.36 && ny <= 0.84 && nx >= 0.18 && nx <= 0.82) {
          r = 247;
          g = 247;
          b = 244;
          // Crisp green rupee-inspired ledger mark inside card
          const inTopBar = ny >= 0.46 && ny <= 0.52 && nx >= 0.30 && nx <= 0.70;
          const inMidBar = ny >= 0.58 && ny <= 0.64 && nx >= 0.30 && nx <= 0.60;
          const inStem = ny >= 0.46 && ny <= 0.75 && nx >= 0.46 && nx <= 0.54;
          const inBase = ny >= 0.70 && ny <= 0.76 && nx >= 0.36 && nx <= 0.64;
          if (inTopBar || inMidBar || inStem || inBase) {
            r = 20;
            g = 83;
            b = 45;
          }
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

const pubDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(pubDir, { recursive: true });

fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), renderBrandIconPng(180, false));
fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), renderBrandIconPng(192, false));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), renderBrandIconPng(512, false));
fs.writeFileSync(path.join(pubDir, 'pwa-maskable-512x512.png'), renderBrandIconPng(512, true));

console.log('Generated PWA PNG icons in public/');
