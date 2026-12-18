/**
 * Zero-dependency ISO/IEC 18004 QR Code (Byte Mode, EC Level M, Versions 1–10)
 * and GIF89a Animated LZW Encoder for Sales Poster Studio.
 */

// ============================================================================
// 1. ISO/IEC 18004 QR Code Generator (Byte Mode, Error Correction Level M)
// ============================================================================

interface QrVersionSpec {
  version: number;
  size: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  blocks: Array<[count: number, dataCodewords: number]>;
  alignments: number[];
}

// EC Level M specifications for QR Versions 1..10 (up to 213 UTF-8 bytes)
const QR_SPECS_M: QrVersionSpec[] = [
  { version: 1, size: 21, totalDataCodewords: 16, ecPerBlock: 10, blocks: [[1, 16]], alignments: [] },
  { version: 2, size: 25, totalDataCodewords: 28, ecPerBlock: 16, blocks: [[1, 28]], alignments: [6, 18] },
  { version: 3, size: 29, totalDataCodewords: 44, ecPerBlock: 26, blocks: [[1, 44]], alignments: [6, 22] },
  { version: 4, size: 33, totalDataCodewords: 64, ecPerBlock: 18, blocks: [[2, 32]], alignments: [6, 26] },
  { version: 5, size: 37, totalDataCodewords: 86, ecPerBlock: 24, blocks: [[2, 43]], alignments: [6, 30] },
  { version: 6, size: 41, totalDataCodewords: 108, ecPerBlock: 16, blocks: [[4, 27]], alignments: [6, 34] },
  { version: 7, size: 45, totalDataCodewords: 124, ecPerBlock: 18, blocks: [[4, 31]], alignments: [6, 22, 38] },
  { version: 8, size: 49, totalDataCodewords: 154, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], alignments: [6, 24, 42] },
  { version: 9, size: 53, totalDataCodewords: 182, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], alignments: [6, 26, 46] },
  { version: 10, size: 57, totalDataCodewords: 216, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], alignments: [6, 28, 50] }
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function bchFormatInfo(ecFormatBits: number, mask: number): number {
  const data = (ecFormatBits << 3) | mask;
  let rem = data << 10;
  for (let i = 4; i >= 0; i--) {
    if (rem & (1 << (i + 10))) rem ^= 0x537 << i;
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionInfo(version: number): number {
  let rem = version << 12;
  for (let i = 5; i >= 0; i--) {
    if (rem & (1 << (i + 12))) rem ^= 0x1f25 << i;
  }
  return (version << 12) | rem;
}

function applyMaskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

export function generateQrMatrix(text: string): boolean[][] {
  const rawBytes = new TextEncoder().encode(text || "https://example.com");
  let spec = QR_SPECS_M[QR_SPECS_M.length - 1];
  for (const candidate of QR_SPECS_M) {
    const countBits = candidate.version >= 10 ? 16 : 8;
    const capacity = candidate.totalDataCodewords - Math.ceil((4 + countBits) / 8);
    if (rawBytes.length <= capacity) {
      spec = candidate;
      break;
    }
  }
  const countBits = spec.version >= 10 ? 16 : 8;
  const maxBytes = spec.totalDataCodewords - Math.ceil((4 + countBits) / 8);
  const bytes = rawBytes.length > maxBytes ? rawBytes.slice(0, maxBytes) : rawBytes;

  // Build bitstream: mode (0100) + byte length + bytes + terminator + padding
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, countBits);
  for (const b of bytes) pushBits(b, 8);
  const totalDataBits = spec.totalDataCodewords * 8;
  const termLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataCodewords = new Uint8Array(spec.totalDataCodewords);
  let cwIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCodewords[cwIdx++] = val;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (cwIdx < spec.totalDataCodewords) {
    dataCodewords[cwIdx++] = padBytes[padIdx++ & 1];
  }

  // Split into RS blocks & compute EC codewords
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const [count, len] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const blk = dataCodewords.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, spec.ecPerBlock));
    }
  }

  // Interleave codewords into final bit sequence
  const finalCodewords: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) finalCodewords.push(blk[i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) finalCodewords.push(ec[i]);
  }

  const size = spec.size;
  const grid: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = dark;
      isFunc[r][c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFunc(r, c, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignments;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      const r = centers[i];
      const c = centers[j];
      if ((i === 0 && j === 0) || (i === 0 && j === centers.length - 1) || (i === centers.length - 1 && j === 0)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = size - 8; i < size; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Version info (V >= 7)
  if (spec.version >= 7) {
    const vBits = bchVersionInfo(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(b, a, bit);
      setFunc(a, b, bit);
    }
  }

  // Place data bits in zigzag order
  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((finalCodewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          grid[r][c] = dark;
        }
      }
    }
  }

  // Pick mask 0..7 minimizing penalty (EC Level M format indicator bits = 00)
  let bestMask = 0;
  let bestScore = Infinity;
  const writeFormat = (m: number, target: boolean[][]) => {
    const fmt = bchFormatInfo(0b00, m);
    for (let i = 0; i <= 5; i++) target[8][i] = ((fmt >> (14 - i)) & 1) === 1;
    target[8][7] = ((fmt >> 8) & 1) === 1;
    target[8][8] = ((fmt >> 7) & 1) === 1;
    target[7][8] = ((fmt >> 6) & 1) === 1;
    for (let i = 9; i < 15; i++) target[14 - i][8] = ((fmt >> (14 - i)) & 1) === 1;
    for (let i = 0; i < 8; i++) target[8][size - 1 - i] = ((fmt >> i) & 1) === 1;
    for (let i = 8; i < 15; i++) target[size - 15 + i][8] = ((fmt >> i) & 1) === 1;
  };

  for (let m = 0; m < 8; m++) {
    const candidate = grid.map((row, r) => row.map((v, c) => (isFunc[r][c] ? v : v !== applyMaskBit(m, r, c))));
    writeFormat(m, candidate);
    let score = 0;
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      let runLen = 1;
      for (let c = 0; c < size; c++) {
        if (candidate[r][c]) darkCount++;
        if (c > 0) {
          if (candidate[r][c] === candidate[r][c - 1]) runLen++;
          else {
            if (runLen >= 5) score += runLen - 2;
            runLen = 1;
          }
        }
      }
      if (runLen >= 5) score += runLen - 2;
    }
    const pct = Math.abs(Math.round((darkCount * 100) / (size * size)) - 50);
    score += Math.floor(pct / 5) * 10;
    if (score < bestScore) {
      bestScore = score;
      bestMask = m;
    }
  }

  const finalGrid = grid.map((row, r) => row.map((v, c) => (isFunc[r][c] ? v : v !== applyMaskBit(bestMask, r, c))));
  writeFormat(bestMask, finalGrid);
  return finalGrid;
}

export function drawQrCodeToCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  darkColor = "#0f172a",
  lightColor = "#ffffff"
) {
  const matrix = generateQrMatrix(text);
  const count = matrix.length;
  const quiet = 1;
  const totalModules = count + quiet * 2;
  const cell = size / totalModules;

  ctx.fillStyle = lightColor;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = darkColor;
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c]) {
        const px = x + (c + quiet) * cell;
        const py = y + (r + quiet) * cell;
        ctx.fillRect(px, py, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

// ============================================================================
// 2. GIF89a Animated LZW Encoder (6x7x6 RGB + Grayscale 256-color Palette)
// ============================================================================

export interface GifFrameInput {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  delayMs: number;
}

const R_LEVELS = [0, 51, 102, 153, 204, 255]; // 6
const G_LEVELS = [0, 42, 85, 128, 170, 213, 255]; // 7
const B_LEVELS = [0, 51, 102, 153, 204, 255]; // 6
// 6*7*6 = 252 + 4 extra brand/slate shades = 256 colors
const EXTRA_COLORS: Array<[number, number, number]> = [
  [15, 23, 42], // #0f172a
  [30, 58, 95], // #1e3a5f
  [22, 119, 255], // #1677ff
  [244, 246, 249] // #f4f6f9
];

function buildGlobalPalette(): Uint8Array {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  for (const r of R_LEVELS) {
    for (const g of G_LEVELS) {
      for (const b of B_LEVELS) {
        pal[idx++] = r;
        pal[idx++] = g;
        pal[idx++] = b;
      }
    }
  }
  for (const [r, g, b] of EXTRA_COLORS) {
    pal[idx++] = r;
    pal[idx++] = g;
    pal[idx++] = b;
  }
  return pal;
}

function quantizeFrameToIndices(rgba: Uint8ClampedArray, pixelCount: number): Uint8Array {
  const out = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];

    // Check close match to exact UI palette accents first
    let bestExtra = -1;
    let bestExtraDist = 900;
    for (let e = 0; e < EXTRA_COLORS.length; e++) {
      const dr = r - EXTRA_COLORS[e][0];
      const dg = g - EXTRA_COLORS[e][1];
      const db = b - EXTRA_COLORS[e][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestExtraDist) {
        bestExtraDist = d;
        bestExtra = 252 + e;
      }
    }
    if (bestExtra >= 0) {
      out[i] = bestExtra;
      continue;
    }

    const ri = Math.round((r * 5) / 255);
    const gi = Math.round((g * 6) / 255);
    const bi = Math.round((b * 5) / 255);
    out[i] = ri * 42 + gi * 6 + bi;
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const outBytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number, size: number) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      outBytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map<number, number>();

  emitCode(clearCode, codeSize);
  if (indices.length === 0) {
    emitCode(eoiCode, codeSize);
    if (bitCount > 0) outBytes.push(bitBuf & 0xff);
    return outBytes;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      emitCode(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emitCode(clearCode, codeSize);
        dict = new Map<number, number>();
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
      }
      prefix = k;
    }
  }
  emitCode(prefix, codeSize);
  emitCode(eoiCode, codeSize);
  if (bitCount > 0) outBytes.push(bitBuf & 0xff);
  return outBytes;
}

export function encodeGif89a(frames: GifFrameInput[]): Uint8Array {
  if (!frames.length) return new Uint8Array(0);
  const W = frames[0].width;
  const H = frames[0].height;
  const palette = buildGlobalPalette();
  const out: number[] = [];

  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header + Logical Screen Descriptor
  pushStr("GIF89a");
  pushU16(W);
  pushU16(H);
  // Global color table flag=1, color res=7 (8-bit), sort=0, size=7 (256 colors)
  out.push(0xf7, 0x00, 0x00);

  // Global Color Table (256 * 3 bytes)
  for (let i = 0; i < palette.length; i++) out.push(palette[i]);

  // NETSCAPE2.0 looping extension (infinite loop)
  out.push(0x21, 0xff, 0x0b);
  pushStr("NETSCAPE2.0");
  out.push(0x03, 0x01, 0x00, 0x00, 0x00);

  for (const frame of frames) {
    // Graphic Control Extension
    const delayCentiseconds = Math.max(1, Math.round(frame.delayMs / 10));
    out.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCentiseconds);
    out.push(0x00, 0x00);

    // Image Descriptor
    out.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(frame.width);
    pushU16(frame.height);
    out.push(0x00); // Use Global Color Table

    // LZW Image Data
    const minCodeSize = 8;
    out.push(minCodeSize);
    const indices = quantizeFrameToIndices(frame.rgba, frame.width * frame.height);
    const compressed = lzwEncode(indices, minCodeSize);

    // Emit in sub-blocks of up to 255 bytes
    for (let off = 0; off < compressed.length; off += 255) {
      const chunkLen = Math.min(255, compressed.length - off);
      out.push(chunkLen);
      for (let j = 0; j < chunkLen; j++) {
        out.push(compressed[off + j]);
      }
    }
    out.push(0x00); // Block Terminator
  }

  // Trailer
  out.push(0x3b);
  return new Uint8Array(out);
}
