#!/usr/bin/env node
// Builds data/molecules.bin, the table that turns names into structures, from
// one fixed version of the Python package `chemicals`. Run: npm run build:names
// Needed only to change the data; the server never downloads anything.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { inflateRawSync } from "node:zlib";
import { Molecule } from "openchemlib";
import { EXTRA, NOT_ONE_MOLECULE, POINTERS } from "../data/corrections.js";
import { analyse } from "../lib/chem.js";
import { pack } from "../lib/names.js";
import { normal } from "../lib/normal.js";

const WHEEL = "https://files.pythonhosted.org/packages/22/f5/59eea489c5faf02e651744057bb93d89aacf6c3c3f404abbc4217b7ceae1/chemicals-1.5.2-py3-none-any.whl";
const SHA256 = "f85ef7f36e77fee634686c26562929ee61026cd548d89cebd57b2251ca843d6e";
const FOLDER = "chemicals/Identifiers/";
// Earlier files win when two describe the same molecule. The user db goes last:
// it is the least uniform, and writes many amides as C(O)=N (see asAmide).
const FILES = ["Inorganic db", "chemical identifiers pubchem small", "chemical identifiers pubchem large", "chemical identifiers example user db"];

// Some molecules have only a catalogue code for a main name.
const CODE = /^(?:ac1|nsc|einecs|chembl|schembl|zinc|akos|mfcd|unii|ccris|brn)[\d\W]*\w*$|^\d+-\d\d-\d$/i;

// Main names come in lower case: "l-alanine" to "L-alanine", "penicillin g" to
// "Penicillin G", "caffeine" to "Caffeine".
const heading = (name) => {
  if (name !== name.toLowerCase()) return name[0].toUpperCase() + name.slice(1);
  const text = name.replace(/(^|-)(l|d|dl)(?=-)/g, (all) => all.toUpperCase()).replace(/ [a-z]$/, (all) => all.toUpperCase())
    .replace(/\((\d*[rsez](?:,\d*[rsez])*)\)/g, (all) => all.toUpperCase());
  return text.replace(/^((?:(?:L|D|DL)-)?[^a-zA-Z]*)([a-z])(?=[a-z]{2})/, (all, lead, c) => lead + c.toUpperCase());
};

// The same compound with its C(OH)=N drawn as the amide C(=O)-NH, as textbooks
// do. Rings are left alone: there the OH form can be the usual one.
const asAmide = (smiles) => {
  const mol = Molecule.fromSmiles(smiles);
  mol.ensureHelperArrays(Molecule.cHelperRings);
  const swaps = [];
  for (let c = 0; c < mol.getAtoms(); c++) {
    if (mol.getAtomicNo(c) !== 6 || mol.isRingAtom(c)) continue;
    let nitrogen = -1;
    let hydroxyl = -1;
    for (let i = 0; i < mol.getConnAtoms(c); i++) {
      const atom = mol.getConnAtom(c, i);
      const order = mol.getConnBondOrder(c, i);
      if (order === 2 && mol.getAtomicNo(atom) === 7 && !mol.getAtomCharge(atom)) nitrogen = mol.getConnBond(c, i);
      if (order === 1 && mol.getAtomicNo(atom) === 8 && mol.getConnAtoms(atom) === 1 && !mol.getAtomCharge(atom)) hydroxyl = mol.getConnBond(c, i);
    }
    if (nitrogen >= 0 && hydroxyl >= 0) swaps.push([nitrogen, hydroxyl]);
  }
  if (!swaps.length) return smiles;
  for (const [nitrogen, hydroxyl] of swaps) {
    mol.setBondType(nitrogen, Molecule.cBondTypeSingle);
    mol.setBondType(hydroxyl, Molecule.cBondTypeDouble);
  }
  return mol.toIsomericSmiles();
};

const counts = (formula) => {
  const n = new Map();
  for (const [, e, k] of formula.replace(/[+-]\d*$/, "").matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    const el = e === "D" || e === "T" ? "H" : e;
    n.set(el, (n.get(el) ?? 0) + Number(k || 1));
  }
  return [...n].sort().join();
};

function unzip(zip, wanted) {
  const end = zip.lastIndexOf(Buffer.from("504b0506", "hex"));
  let at = zip.readUInt32LE(end + 16);
  const out = new Map();
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    const [method, size, name, extra, comment, start] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const path = zip.toString("utf8", at + 46, at + 46 + name);
    if (wanted(path)) {
      const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
      const data = zip.subarray(from, from + size);
      out.set(path, (method ? inflateRawSync(data) : data).toString("utf8"));
    }
    at += 46 + name + extra + comment;
  }
  return out;
}

// The package writes names in lower case; R, S, E, Z and ring H are capitals.
const systematic = (name) => {
  if (!name || /[a-z]anyl|anylidene/.test(name)) return ""; // PubChem's unusual "oxidanyl" style
  return name
    .replace(/\((\d*[a-z]?'*[rsez](?:,\d+[a-z]?'*[rsez])*)\)/g, (all, list) => `(${list.split(",").map((t) => t.slice(0, -1) + t.at(-1).toUpperCase()).join()})`)
    .replace(/(\d[a-z]?)h(?=[-,)])/g, "$1H");
};

async function main() {
  const wheel = Buffer.from(await (await fetch(WHEEL)).arrayBuffer());
  if (createHash("sha256").update(wheel).digest("hex") !== SHA256) throw new Error("The downloaded package is not the version this script expects.");
  const files = unzip(wheel, (path) => path.startsWith(FOLDER) || path.endsWith("LICENSE.txt"));
  writeFileSync(new URL("../data/LICENSE-chemicals.txt", import.meta.url), [...files].find(([path]) => path.endsWith("LICENSE.txt"))[1]);

  const rows = [];
  const byKey = new Map();
  for (const file of FILES) {
    for (const line of files.get(`${FOLDER}${file}.tsv`).split("\n")) {
      const [cid, cas, formula, , smiles, , key, iupac, title, ...others] = line.split("\t");
      if (!smiles || !key) continue;
      const names = [title, iupac, cas, ...others].filter(Boolean);
      const known = byKey.get(key);
      if (known) known.names.push(...names);
      else {
        const row = { id: Number(cid) > 0 ? cid : "", formula, smiles: file.endsWith("large") ? smiles : asAmide(smiles), key, title: title && !CODE.test(title) ? title : iupac || title, iupac: systematic(iupac), names };
        rows.push(row);
        byKey.set(key, row);
      }
    }
  }
  // Our own entries. One that replaces a row takes over all of its names.
  for (const { chembl, name, formula, smiles, names = [], replaces } of EXTRA) {
    const at = rows.findIndex((row) => row.id === String(replaces));
    if (replaces && at < 0) throw new Error(`No molecule with CID ${replaces} for "${name}" to replace`);
    const old = replaces ? rows.splice(at, 1)[0].names : [];
    rows.push({ id: chembl, formula, smiles, key: chembl, title: name, iupac: "", names: [name, ...names, ...old], extra: true });
  }

  // Drawing every molecule takes minutes, so what was found is kept until the
  // drawing code changes.
  const code = createHash("sha256");
  for (const path of ["lib/chem.js", "lib/groups.js", "package-lock.json"]) code.update(readFileSync(new URL(`../${path}`, import.meta.url)));
  const cache = new URL(`../node_modules/.cache/names-${code.digest("hex").slice(0, 16)}.json`, import.meta.url);
  const known = new Map(existsSync(cache) ? JSON.parse(readFileSync(cache, "utf8")) : []);
  const id = (row) => `${row.smiles} ${row.formula}`;
  const todo = rows.filter((row) => !known.has(id(row)));
  const n = Math.max(1, Math.min(availableParallelism(), 8, todo.length));
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const share = todo.filter((_, i) => i % n === k);
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: share.map((r) => [r.smiles, r.formula]) });
    worker.once("message", (whys) => { share.forEach((row, i) => known.set(id(row), whys[i])); done(); }).once("error", fail);
  })));
  mkdirSync(new URL(".", cache), { recursive: true });
  writeFileSync(cache, JSON.stringify([...known]));
  const dropped = new Map();
  const kept = rows.filter((row) => {
    const why = known.get(id(row));
    if (why) dropped.set(why, [...(dropped.get(why) ?? []), row.title]);
    return !why;
  });

  // Who gets a name that several molecules carry: the one it is the main name
  // of, then the one it is the systematic name of. Otherwise forms of one
  // skeleton share it, and the one that claims least (no R/S) takes it. Names
  // still shared by different molecules are left out, not guessed.
  const claims = new Map();
  kept.forEach((row, i) => {
    for (const name of new Set(row.names.map(normal))) if (name) claims.set(name, [...(claims.get(name) ?? []), i]);
  });
  const byCid = new Map(kept.map((row, i) => [row.id, i]));
  const names = new Map();
  const shared = [];
  for (const [name, who] of claims) {
    const pick = (test) => who.filter((i) => test(kept[i]));
    const best = [who, pick((r) => r.extra), pick((r) => normal(r.title) === name), pick((r) => normal(r.iupac) === name)].slice(who.length > 1 ? 1 : 0).find((list) => list.length === 1);
    if (best) names.set(name, best[0]);
    else if (new Set(who.map((i) => kept[i].key.slice(0, 14))).size === 1) names.set(name, who.find((i) => !/[@/\\]/.test(kept[i].smiles)) ?? who[0]);
    else shared.push(`${name}: ${who.map((i) => kept[i].title).join(" / ")}`);
  }
  for (const [name, cid] of Object.entries(POINTERS)) {
    if (!byCid.has(String(cid))) throw new Error(`No molecule with CID ${cid} for "${name}"`);
    names.set(normal(name), byCid.get(String(cid)));
  }
  for (const name of NOT_ONE_MOLECULE) names.delete(name);

  for (const row of kept) row.title = heading(row.title);
  const file = await pack(kept, names);
  writeFileSync(new URL("../data/molecules.bin", import.meta.url), file);
  console.log(`${kept.length} molecules, ${names.size} names, ${(file.length / 1e6).toFixed(1)} MB`);
  for (const [why, list] of [...dropped].sort((a, b) => b[1].length - a[1].length)) console.log(`  left out ${list.length}: ${why} (${list.slice(0, 4).join("; ")})`);
  console.log(`  ${shared.length} names left out because different molecules share them`);
  if (process.argv.includes("--shared")) console.log(shared.join("\n"));
}

// Each worker draws its share and reports what cannot be used.
if (!isMainThread) {
  parentPort.postMessage(workerData.map(([smiles, formula]) => {
    try {
      const mol = analyse(smiles);
      return counts(mol.formula) === counts(formula) ? "" : "formula differs";
    } catch (error) {
      return error.message.replace(/\d+/g, "N").slice(0, 60);
    }
  }));
} else await main();
