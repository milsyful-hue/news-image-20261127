// One-day news image: Friday 27 November 2026.
// Node 22, standard library only, no network.
//
// The repository ships the finished infographic as entry.png. This program
// copies it into the grader's output directory and checks the copy is a
// complete, well-formed PNG within the competition's limits, so a broken
// file fails here instead of reaching the judge. The shipped image is
// fixed, so both runs write identical bytes.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_BYTES = 1024 * 1024;
const MAX_SIDE = 1024;

function die(reason: string): never {
  throw new Error(`entry.png failed validation: ${reason}`);
}

// Build the CRC-32 (IEEE 802.3) lookup table once, then use it to checksum
// a byte range. The table is derived from the polynomial 0xedb88320.
function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let value = 0; value < 256; value++) {
    let remainder = value;
    for (let bit = 0; bit < 8; bit++) {
      remainder = remainder & 1 ? 0xedb88320 ^ (remainder >>> 1) : remainder >>> 1;
    }
    table[value] = remainder >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function checksum(data: Buffer, from: number, to: number): number {
  let crc = 0xffffffff;
  for (let i = from; i < to; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validatePng(data: Buffer): { width: number; height: number } {
  if (data.length > MAX_BYTES) {
    die(`is ${data.length} bytes, over the 1 MiB limit`);
  }
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (data[i] !== PNG_MAGIC[i]) die("does not start with the PNG signature");
  }
  if (data.toString("ascii", 12, 16) !== "IHDR") die("first chunk is not IHDR");
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    die(`is ${width}x${height}, over the 1024x1024 limit`);
  }
  // Walk the chunk list, checking every chunk's CRC, until IEND.
  let cursor = 8;
  let sawEnd = false;
  while (cursor < data.length) {
    if (cursor + 8 > data.length) die("chunk header is cut off");
    const size = data.readUInt32BE(cursor);
    const kind = data.toString("ascii", cursor + 4, cursor + 8);
    const end = cursor + 12 + size;
    if (end > data.length) die(`${kind} chunk is cut off`);
    const recorded = data.readUInt32BE(cursor + 8 + size);
    if (checksum(data, cursor + 4, cursor + 8 + size) !== recorded) {
      die(`${kind} chunk has a bad CRC`);
    }
    if (kind === "IEND") {
      sawEnd = true;
      if (end !== data.length) die("bytes follow the IEND chunk");
      break;
    }
    cursor = end;
  }
  if (!sawEnd) die("no IEND chunk");
  return { width, height };
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dest = path.join(outDir, "entry.png");
  fs.mkdirSync(outDir, { recursive: true });
  fs.copyFileSync(path.join(here, "entry.png"), dest);
  const data = fs.readFileSync(dest);
  const { width, height } = validatePng(data);
  console.log(`wrote entry.png (${width}x${height}, ${data.length} bytes)`);
}

main();
