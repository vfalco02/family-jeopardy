/**
 * Minimal, zero-dependency QR code encoder (ISO/IEC 18004, Byte mode, ECC Level M,
 * Versions 1–6 — up to 106 UTF-8 bytes, plenty for LAN URLs).
 */

type VersionSpec = {
  version: number
  size: number
  dataCodewords: number
  ecPerBlock: number
  blocks: number
  align: number[]
}

const VERSIONS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, ecPerBlock: 10, blocks: 1, align: [] },
  { version: 2, size: 25, dataCodewords: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
  { version: 6, size: 41, dataCodewords: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] },
]

// GF(256) with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x = x << 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]!
}

const gfMul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!)

function rsGenerator(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1])
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1)
    const root = GF_EXP[i]!
    for (let j = 0; j < poly.length; j++) {
      next[j] = next[j]! ^ poly[j]!
      next[j + 1] = next[j + 1]! ^ gfMul(poly[j]!, root)
    }
    poly = next
  }
  return poly
}

function rsEncode(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen)
  const msg = new Uint8Array(data.length + ecLen)
  msg.set(data)
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i]!
    if (coef === 0) continue
    for (let j = 0; j < gen.length; j++) {
      msg[i + j] = msg[i + j]! ^ gfMul(gen[j]!, coef)
    }
  }
  return msg.slice(data.length)
}

function formatBits(mask: number): number {
  // ECC Level M = 00
  const data = mask & 0b111
  let rem = data << 10
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0b10100110111 << (i - 10)
  }
  return ((data << 10) | rem) ^ 0b101010000010010
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function encodeData(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = []
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1)
  }

  // Byte mode indicator (0100) + 8-bit length + payload
  push(0b0100, 4)
  push(bytes.length, 8)
  for (const b of bytes) push(b, 8)

  const totalBits = spec.dataCodewords * 8
  const termLen = Math.min(4, totalBits - bits.length)
  for (let i = 0; i < termLen; i++) bits.push(0)
  while (bits.length % 8 !== 0) bits.push(0)

  const data = new Uint8Array(spec.dataCodewords)
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b]!
    data[i] = byte
  }
  const pads = [0xec, 0x11]
  for (let i = bits.length / 8, p = 0; i < spec.dataCodewords; i++, p++) {
    data[i] = pads[p % 2]!
  }

  // Split into equal blocks (all V1–V6 at ECC-M divide evenly) and interleave
  const blockDataLen = spec.dataCodewords / spec.blocks
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  for (let b = 0; b < spec.blocks; b++) {
    const slice = data.slice(b * blockDataLen, (b + 1) * blockDataLen)
    dataBlocks.push(slice)
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock))
  }

  const out = new Uint8Array(spec.dataCodewords + spec.blocks * spec.ecPerBlock)
  let idx = 0
  for (let i = 0; i < blockDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) out[idx++] = dataBlocks[b]![i]!
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) out[idx++] = ecBlocks[b]![i]!
  }
  return out
}

function buildMatrix(spec: VersionSpec, codewords: Uint8Array): boolean[][] {
  const n = spec.size
  // 0 = unset, 1 = light, 2 = dark
  const grid: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(n))
  const isFunc: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(n))

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return
    grid[r]![c] = dark ? 2 : 1
    isFunc[r]![c] = 1
  }

  // Finder patterns + separators
  const drawFinder = (tr: number, tc: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6
        const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
        setFunc(tr + dr, tc + dc, inOuter && (onBorder || inInner))
      }
    }
  }
  drawFinder(0, 0)
  drawFinder(0, n - 7)
  drawFinder(n - 7, 0)

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunc(6, i, i % 2 === 0)
    setFunc(i, 6, i % 2 === 0)
  }

  // Alignment patterns (skip corners occupied by finders)
  for (const r of spec.align) {
    for (const c of spec.align) {
      if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc))
          setFunc(r + dr, c + dc, dist !== 1)
        }
      }
    }
  }

  // Dark module + reserve format info areas
  setFunc(n - 8, 8, true)
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8]![i]) setFunc(8, i, false)
    if (!isFunc[i]![8]) setFunc(i, 8, false)
  }
  for (let i = 0; i < 8; i++) setFunc(8, n - 1 - i, false)
  for (let i = 0; i < 7; i++) setFunc(n - 1 - i, 8, false)

  // Place data bits in upward/downward 2-column zig-zag
  let bitIdx = 0
  const totalBits = codewords.length * 8
  let upward = true
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5 // skip vertical timing column
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx
        if (isFunc[r]![c]) continue
        const bit = bitIdx < totalBits ? (codewords[bitIdx >> 3]! >> (7 - (bitIdx & 7))) & 1 : 0
        bitIdx++
        grid[r]![c] = bit ? 2 : 1
      }
    }
    upward = !upward
  }

  // Evaluate all 8 masks and pick the lowest penalty
  let bestMask = 0
  let bestScore = Infinity
  let bestBoard: boolean[][] = []

  for (let m = 0; m < 8; m++) {
    const maskFn = MASKS[m]!
    const board: boolean[][] = Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, c) => {
        const dark = grid[r]![c] === 2
        return isFunc[r]![c] ? dark : maskFn(r, c) ? !dark : dark
      }),
    )

    // Write format bits
    const fmt = formatBits(m)
    for (let i = 0; i <= 5; i++) board[8]![i] = ((fmt >> (14 - i)) & 1) === 1
    board[8]![7] = ((fmt >> 8) & 1) === 1
    board[8]![8] = ((fmt >> 7) & 1) === 1
    board[7]![8] = ((fmt >> 6) & 1) === 1
    for (let i = 0; i <= 5; i++) board[5 - i]![8] = ((fmt >> (5 - i)) & 1) === 1

    for (let i = 0; i < 8; i++) board[8]![n - 1 - i] = ((fmt >> i) & 1) === 1
    for (let i = 0; i < 7; i++) board[n - 1 - i]![8] = ((fmt >> (14 - i)) & 1) === 1

    const score = penalty(board)
    if (score < bestScore) {
      bestScore = score
      bestMask = m
      bestBoard = board
    }
  }
  void bestMask
  return bestBoard
}

function penalty(b: boolean[][]): number {
  const n = b.length
  let score = 0
  // Rule 1: runs of 5+ same-colored modules
  for (let r = 0; r < n; r++) {
    let runR = 1
    let runC = 1
    for (let c = 1; c < n; c++) {
      if (b[r]![c] === b[r]![c - 1]) {
        runR++
        if (runR === 5) score += 3
        else if (runR > 5) score += 1
      } else runR = 1

      if (b[c]![r] === b[c - 1]![r]) {
        runC++
        if (runC === 5) score += 3
        else if (runC > 5) score += 1
      } else runC = 1
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = b[r]![c]
      if (v === b[r]![c + 1] && v === b[r + 1]![c] && v === b[r + 1]![c + 1]) score += 3
    }
  }
  // Rule 4: dark/light balance
  let dark = 0
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (b[r]![c]) dark++
  const pct = (dark * 100) / (n * n)
  score += Math.floor(Math.abs(pct - 50) / 5) * 10
  return score
}

/** Encode a string (e.g. a LAN URL) into a boolean QR matrix (true = dark module). */
export function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  // 4 bits mode + 8 bits len = 12 bits -> 2 bytes overhead (safe margin)
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords)
  if (!spec) throw new Error(`QR text too long (${bytes.length} bytes)`)
  return buildMatrix(spec, encodeData(bytes, spec))
}

/** Render a crisp SVG path string for all dark modules in a QR matrix. */
export function qrSvgData(text: string): { size: number; path: string } {
  const m = qrMatrix(text)
  const parts: string[] = []
  for (let r = 0; r < m.length; r++) {
    for (let c = 0; c < m.length; c++) {
      if (m[r]![c]) parts.push(`M${c},${r}h1v1h-1z`)
    }
  }
  return { size: m.length, path: parts.join('') }
}
