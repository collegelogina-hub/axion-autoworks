// Compact pure-JS QR Code (Model 2, Byte mode, ECC Level M) matrix generator.
// Returns a 2D boolean[][] (true = dark module) suitable for crisp PDF & SVG rendering.

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsPoly(deg) {
  let p = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(p.length + 1).fill(0);
    for (let j = 0; j < p.length; j++) {
      next[j] ^= p[j];
      next[j + 1] ^= gfMul(p[j], EXP[i]);
    }
    p = next;
  }
  return p;
}

function rsEncode(data, ecLen) {
  const gen = rsPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version 1..6 specs for ECC Level M: [totalDataBytes, ecBytesPerBlock, numBlocks, alignmentCenters]
const VERSIONS_M = {
  1: [16, 10, 1, []],
  2: [28, 16, 1, [6, 18]],
  3: [44, 26, 1, [6, 22]],
  4: [64, 18, 2, [6, 26]],
  5: [86, 24, 2, [6, 30]],
  6: [108, 16, 4, [6, 34]],
};

function placeFinder(grid, reserved, r0, c0) {
  const size = grid.length;
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      reserved[r][c] = true;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      grid[r][c] = inOuter && (onBorder || inInner);
    }
  }
}

function placeAlignment(grid, reserved, r0, c0) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      reserved[r][c] = true;
      grid[r][c] = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
    }
  }
}

function formatBits(mask) {
  // ECC Level M = 00, mask = 0..7 -> 5-bit data
  const data = (0b00 << 3) | mask;
  let bch = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((bch >> i) & 1) bch ^= poly << (i - 10);
  }
  return ((data << 10) | bch) ^ 0b101010000010010;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  let ver = 1;
  while (ver <= 6 && bytes.length + 2 > VERSIONS_M[ver][0]) ver++;
  if (ver > 6) ver = 6;

  const [totalData, ecPerBlock, blocks, align] = VERSIONS_M[ver];
  const maxPayload = totalData - 2;
  const payload = bytes.slice(0, maxPayload);

  // Bit stream: 0100 (Byte mode), 8-bit length, payload, terminator, pad bytes
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  pushBits(0, Math.min(4, totalData * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (bits.length < totalData * 8) {
    pushBits(padBytes[pi % 2], 8);
    pi++;
  }

  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < totalData; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    dataBytes[i] = val;
  }

  const blockSize = Math.floor(totalData / blocks);
  const extraBlocks = totalData % blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let i = 0; i < blocks; i++) {
    const len = blockSize + (i >= blocks - extraBlocks ? 1 : 0);
    const blk = dataBytes.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }

  const finalBytes = [];
  const maxDataLen = blockSize + (extraBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) finalBytes.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) finalBytes.push(ec[i]);
  }

  const size = ver * 4 + 17;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  placeFinder(grid, reserved, 0, 0);
  placeFinder(grid, reserved, 0, size - 7);
  placeFinder(grid, reserved, size - 7, 0);

  if (align.length > 0) {
    for (const r of align) {
      for (const c of align) {
        if (reserved[r][c]) continue;
        placeAlignment(grid, reserved, r, c);
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Dark module & reserve format info
  reserved[size - 8][8] = true;
  grid[size - 8][8] = true;
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }

  // Place data bits in zig-zag
  const allBits = [];
  for (const b of finalBytes) {
    for (let i = 7; i >= 0; i--) allBits.push((b >> i) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[r][c]) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          // Use mask 0: (r + c) % 2 === 0
          grid[r][c] = ((r + c) % 2 === 0) ? bit === 0 : bit === 1;
        }
      }
    }
    up = !up;
  }

  // Write format info for mask 0
  const fmt = formatBits(0);
  const fmtBits = [];
  for (let i = 14; i >= 0; i--) fmtBits.push((fmt >> i) & 1);
  const coords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const coords2 = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
  ];
  for (let i = 0; i < 15; i++) {
    const val = fmtBits[i] === 1;
    grid[coords1[i][0]][coords1[i][1]] = val;
    grid[coords2[i][0]][coords2[i][1]] = val;
  }

  return grid;
}
