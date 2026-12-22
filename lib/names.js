// Finds a molecule by name in data/molecules.bin, which ships with the server:
// nothing is sent anywhere. The file is many small compressed blocks, so one
// lookup reads two of them instead of all 900,000 names.
import { closeSync, openSync, readSync } from "node:fs";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompressSync, constants } from "node:zlib";
import { normal } from "./normal.js";

const NAME_BLOCKS = 512;
const ROWS_PER_BLOCK = 256;

// FNV-1a: only spreads names over blocks.
const blockOf = (name) => {
  let h = 0x811c9dc5;
  for (const byte of Buffer.from(name)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h % NAME_BLOCKS;
};

// Layout: name block count, row block count, where each block ends, blocks.
export async function pack(rows, names) {
  const lines = Array.from({ length: NAME_BLOCKS }, () => []);
  for (const [name, row] of names) lines[blockOf(name)].push(`${name}\t${row}`);
  const blocks = lines.map((list) => list.sort().join("\n"));
  for (let i = 0; i < rows.length; i += ROWS_PER_BLOCK) {
    blocks.push(rows.slice(i, i + ROWS_PER_BLOCK).map((r) => [r.id, r.smiles, r.title, r.iupac].join("\t")).join("\n"));
  }
  const packed = await Promise.all(blocks.map((text) => promisify(brotliCompress)(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })));
  const head = Buffer.alloc(4 * (packed.length + 2));
  head.writeUInt32LE(NAME_BLOCKS, 0);
  head.writeUInt32LE(packed.length - NAME_BLOCKS, 4);
  let end = head.length;
  packed.forEach((block, i) => head.writeUInt32LE((end += block.length), 8 + 4 * i));
  return Buffer.concat([head, ...packed]);
}

export function createLookup(file = new URL("../data/molecules.bin", import.meta.url)) {
  let ends;
  const read = (from, length) => {
    const buffer = Buffer.alloc(length);
    const fd = openSync(file, "r");
    try {
      readSync(fd, buffer, 0, length, from);
    } finally {
      closeSync(fd);
    }
    return buffer;
  };
  const block = (i) => {
    if (!ends) {
      const first = read(0, 8);
      const count = first.readUInt32LE(0) + first.readUInt32LE(4);
      const table = read(8, 4 * count);
      ends = [8 + 4 * count, ...Array.from({ length: count }, (_, k) => table.readUInt32LE(4 * k))];
    }
    return brotliDecompressSync(read(ends[i], ends[i + 1] - ends[i])).toString("utf8").split("\n");
  };

  // The molecule, or undefined when the table has no such name.
  return function lookup(input) {
    const name = normal(input);
    const line = block(blockOf(name)).find((l) => l.startsWith(`${name}\t`));
    if (!line) return undefined;
    const row = Number(line.slice(name.length + 1));
    const [id, smiles, title, iupac] = block(NAME_BLOCKS + Math.floor(row / ROWS_PER_BLOCK))[row % ROWS_PER_BLOCK].split("\t");
    return { smiles, name: title, ...(iupac && { iupac }), source: !id ? "chemicals package" : id.startsWith("CHEMBL") ? `ChEMBL ${id}` : `PubChem CID ${id}` };
  };
}
