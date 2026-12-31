#!/usr/bin/env node
// Builds data/molecules.bin, the table that turns names into structures, from
// one fixed version of the Python package `chemicals`. Run: npm run build:names
// Needed only to change the data; the server never downloads anything.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { inflateRawSync } from "node:zlib";
import { Molecule } from "openchemlib";
import { EXTRA, HEADINGS, LEFT_OUT, MISLABELLED, POINTERS, REDRAWN } from "../data/corrections.js";
import { pack } from "../lib/names.js";
import { normal } from "../lib/normal.js";
import { CAS, heading, labels, refuses, systematic } from "./name-rules.js";

const WHEEL = "https://files.pythonhosted.org/packages/22/f5/59eea489c5faf02e651744057bb93d89aacf6c3c3f404abbc4217b7ceae1/chemicals-1.5.2-py3-none-any.whl";
const SHA256 = "f85ef7f36e77fee634686c26562929ee61026cd548d89cebd57b2251ca843d6e";
const FOLDER = "chemicals/Identifiers/";
// Earlier files win when two describe the same molecule. The user db goes last:
// it is the least uniform (see usualForm).
const FILES = ["Inorganic db", "chemical identifiers pubchem small", "chemical identifiers pubchem large", "chemical identifiers example user db", "Anion db", "Cation db"];

// Some molecules have only a catalogue code for a main name.
const CODE = /^(?:ac1|nsc|einecs|chembl|schembl|zinc|akos|mfcd|unii|ccris|brn|dtxsid|hsdb|dsstox_[a-z]+_|ctk|ksc|sbb|bbl|stk|stl|ag-[a-z]-|agn-pc-|ai3-|ls-|tl ?)[\s-]*\d[\w-]*$|^\d+-\d\d-\d$/i;

// The same compound in the form textbooks draw. The package's user db writes
// amides as C(OH)=N and ring amines as C(=NH)-NH: here C(=O)-NH and C(NH2)=N.
// Aromatic rings are left alone: there the OH form can be the usual one.
const usualForm = (smiles) => {
  const mol = Molecule.fromSmiles(smiles);
  let changed = false;
  const swap = (single, double) => {
    mol.setBondType(single, Molecule.cBondTypeSingle);
    mol.setBondType(double, Molecule.cBondTypeDouble);
    changed = true;
  };
  for (const amines of [false, true]) {
    mol.ensureHelperArrays(Molecule.cHelperRings);
    for (let c = 0; c < mol.getAtoms(); c++) {
      if (mol.getAtomicNo(c) !== 6 || mol.isAromaticAtom(c)) continue;
      const bonds = Array.from({ length: mol.getConnAtoms(c) }, (_, i) => ({ atom: mol.getConnAtom(c, i), bond: mol.getConnBond(c, i), order: mol.getConnBondOrder(c, i) }));
      const plain = ({ atom }, element) => mol.getAtomicNo(atom) === element && !mol.getAtomCharge(atom);
      const imine = bonds.find((b) => b.order === 2 && plain(b, 7) && (!amines || mol.getConnAtoms(b.atom) === 1));
      if (!imine) continue;
      if (!amines) {
        const hydroxyl = bonds.find((b) => b.order === 1 && plain(b, 8) && mol.getConnAtoms(b.atom) === 1);
        if (hydroxyl) swap(imine.bond, hydroxyl.bond);
        continue;
      }
      // The ring N that gives up its H: best one not beside a C=O.
      const besideCarbonyl = (n) => Array.from({ length: mol.getConnAtoms(n) }, (_, i) => mol.getConnAtom(n, i)).some((x) => x !== c && mol.getAtomicNo(x) === 6 && Array.from({ length: mol.getConnAtoms(x) }, (_, j) => j).some((j) => mol.getConnBondOrder(x, j) === 2 && mol.getAtomicNo(mol.getConnAtom(x, j)) === 8));
      const ring = bonds.filter((b) => b.order === 1 && plain(b, 7) && mol.isRingAtom(b.atom) && mol.isRingAtom(c) && mol.getImplicitHydrogens(b.atom) > 0 && !mol.isAromaticAtom(b.atom));
      const giver = ring.find((b) => !besideCarbonyl(b.atom)) ?? ring[0];
      if (giver) swap(imine.bond, giver.bond);
    }
  }
  return changed ? mol.toIsomericSmiles() : smiles;
};

// Guanine and its relatives with the ring H on the N beside the C=O, as every
// textbook draws them: C(=O)-N=C-NH becomes C(=O)-NH-C=N.
const lactam = (smiles) => {
  if (!/N/i.test(smiles) || !smiles.includes("=O")) return smiles;
  const mol = Molecule.fromSmiles(smiles);
  mol.ensureHelperArrays(Molecule.cHelperRings);
  const near = (a) => Array.from({ length: mol.getConnAtoms(a) }, (_, i) => ({ atom: mol.getConnAtom(a, i), bond: mol.getConnBond(a, i), order: mol.getConnBondOrder(a, i) }));
  const ringN = (a) => mol.getAtomicNo(a) === 7 && mol.isRingAtom(a) && !mol.getAtomCharge(a);
  let changed = false;
  for (let n = 0; n < mol.getAtoms(); n++) {
    if (!ringN(n) || mol.getAllHydrogens(n) || mol.getConnAtoms(n) !== 2) continue;
    const carbonyl = near(n).find((b) => b.order === 1 && mol.getAtomicNo(b.atom) === 6 && mol.isRingAtom(b.atom) && near(b.atom).some((x) => x.order === 2 && mol.getAtomicNo(x.atom) === 8));
    const imine = near(n).find((b) => b.order === 2 && mol.getAtomicNo(b.atom) === 6 && mol.isRingAtom(b.atom));
    const giver = imine && near(imine.atom).find((b) => b.atom !== n && b.order === 1 && ringN(b.atom) && mol.getConnAtoms(b.atom) === 2 && mol.getAllHydrogens(b.atom) === 1);
    if (!carbonyl || !giver) continue;
    mol.setBondType(imine.bond, Molecule.cBondTypeSingle);
    mol.setBondType(giver.bond, Molecule.cBondTypeDouble);
    mol.ensureHelperArrays(Molecule.cHelperRings);
    changed = true;
  }
  return changed ? mol.toIsomericSmiles() : smiles;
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

async function main() {
  const wheel = Buffer.from(await (await fetch(WHEEL)).arrayBuffer());
  if (createHash("sha256").update(wheel).digest("hex") !== SHA256) throw new Error("The downloaded package is not the version this script expects.");
  const files = unzip(wheel, (path) => path.startsWith(FOLDER) || path.endsWith("LICENSE.txt"));
  writeFileSync(new URL("../data/LICENSE-chemicals.txt", import.meta.url), [...files].find(([path]) => path.endsWith("LICENSE.txt"))[1]);

  // One row per structure. A structure in several files keeps every title.
  const rows = [];
  const byKey = new Map();
  for (const file of FILES) {
    for (const line of files.get(`${FOLDER}${file}.tsv`).split("\n")) {
      const [cid, cas, formula, , smiles, , key, iupac, title, ...others] = line.split("\t");
      if (!smiles || !key) continue;
      let row = byKey.get(key);
      if (!row) {
        const drawn = REDRAWN[cid] ?? lactam(file.endsWith("large") ? smiles : usualForm(smiles));
        // A systematic name spells out the tautomer, so a redrawn one loses it.
        row = { id: Number(cid) > 0 ? cid : "", formula, smiles: drawn, key, iupac: drawn === smiles ? systematic(iupac) : "", iupacRaw: iupac, given: [], names: [], cas: new Set() };
        rows.push(row);
        byKey.set(key, row);
      }
      if (CAS.test(cas)) row.cas.add(cas);
      if (title && !CODE.test(title)) row.given.push(title);
      // A CAS number among the synonyms is often a relative's.
      row.names.push(...[title, iupac, ...others].filter((name) => name && !CAS.test(name)));
    }
  }
  // Our own entries. One that replaces a row takes over all of its names.
  for (const { chembl, name, formula, smiles, names = [], replaces } of EXTRA) {
    const at = rows.findIndex((row) => row.id === String(replaces));
    if (replaces && at < 0) throw new Error(`No molecule with CID ${replaces} for "${name}" to replace`);
    const old = replaces ? rows.splice(at, 1)[0] : { names: [], cas: [] };
    rows.push({ id: chembl, formula, smiles, key: chembl, iupac: "", given: [name], names: [name, ...names.filter((n) => !CAS.test(n)), ...old.names], cas: new Set([...names.filter((n) => CAS.test(n)), ...old.cas]), extra: true, own: new Set([name, ...names].map(normal)) });
  }

  // Drawing every molecule takes minutes, so what was found is kept until the
  // drawing code changes.
  const code = createHash("sha256");
  for (const path of ["lib/chem.js", "lib/groups.js", "scripts/check-molecule.js", "package-lock.json"]) code.update(readFileSync(new URL(`../${path}`, import.meta.url)));
  const cache = new URL(`../node_modules/.cache/names-${code.digest("hex").slice(0, 16)}.json`, import.meta.url);
  const known = new Map(existsSync(cache) ? JSON.parse(readFileSync(cache, "utf8")) : []);
  const id = (row) => `${row.smiles} ${row.formula}`;
  const todo = rows.filter((row) => !known.has(id(row)));
  const n = Math.max(1, Math.min(availableParallelism(), 8, todo.length));
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const share = todo.filter((_, i) => i % n === k);
    const worker = new Worker(new URL("./check-molecule.js", import.meta.url), { workerData: share.map((r) => [r.smiles, r.formula]) });
    worker.once("message", (found) => { share.forEach((row, i) => known.set(id(row), found[i])); done(); }).once("error", fail);
  })));
  mkdirSync(new URL(".", cache), { recursive: true });
  writeFileSync(cache, JSON.stringify([...known]));

  // Which names each structure may keep (see name-rules.js), and its heading:
  // its own title if that survives, else its systematic name, else the first
  // name that does.
  const refused = new Map();
  const dropped = new Map();
  const drop = (row, why) => {
    row.why = why;
    dropped.set(why, [...(dropped.get(why) ?? []), row.given[0] ?? row.names[0]]);
  };
  for (const row of rows) {
    const info = known.get(id(row));
    row.titles = new Set(row.given.map(normal));
    row.all = new Map(); // normal name, as first written
    for (const name of [...row.names, ...row.cas]) if (normal(name) && !row.all.has(normal(name))) row.all.set(normal(name), name);
    if (info.why || MISLABELLED.includes(Number(row.id))) {
      drop(row, info.why ?? "mislabelled in the package");
      continue;
    }
    row.plain = !/[@/\\]|\[\d/.test(row.smiles);
    row.ok = new Map();
    for (const [name, raw] of row.all) {
      // Our own names are checked by hand; the ones a replaced row hands over are not.
      const why = row.own?.has(name) ? "" : refuses(name, raw, row, info, row.all);
      if (why) refused.set(why, [...(refused.get(why) ?? []), `${raw} | ${row.given[0] ?? ""} | ${row.id}`]);
      else row.ok.set(name, raw);
      // D/L, (+)/(-) and levo/dextro cannot be checked against a structure. So
      // where one structure refuses such a name, it must not pass to another
      // that only lists it as a synonym: "dextrorphan" to levorphanol.
      const label = why && labels(name);
      if (label && /^(opposite name|D\/L opposite|handed name|racemic name)/.test(why) && !(label.r + label.s + label.e + label.z + label.cis + label.trans)) (row.held ??= new Set()).add(name);
    }
    // "dl-Xylose" on a one-handed structure: "xylose" if the package has that too.
    const bare = row.given.map((name) => normal(name).replace(/^(dl|d|l|\(.{1,3}\)|cis|trans)-/, "")).find((name) => row.ok.has(name));
    // "sodium;periodate" is how PubChem names what has no name: a last resort.
    const fits = (name) => row.ok.has(normal(name)) && !name.includes(";");
    const title = HEADINGS[row.id] ?? row.given.find(fits) ?? row.ok.get(bare);
    // The systematic name must pass the same rules to be shown.
    if (row.iupac && !row.ok.has(normal(row.iupacRaw))) row.iupac = "";
    row.title = title ?? (row.iupac || [...row.ok.values()].find((name) => fits(name) && !CAS.test(name) && !CODE.test(name)) || row.given.find((name) => row.ok.has(normal(name))));
    if (!row.title) drop(row, "no name left that fits it");
  }

  // Who gets a name that several structures carry: ours, then the one it is the
  // title of, then the one it is the systematic name of. Otherwise, if all are
  // forms of one skeleton and the name has no stereo label, the form without
  // stereo or isotopes takes it. Anything else is left out, not guessed. A
  // structure that was left out still counts here, so its names do not pass to
  // a relative that only lists them as a synonym.
  const claims = new Map();
  rows.forEach((row, i) => {
    for (const name of [...(row.why ? row.all : row.ok).keys(), ...(row.held ?? [])]) claims.set(name, [...(claims.get(name) ?? []), i]);
  });
  const names = new Map();
  const shared = [];
  for (const [name, who] of claims) {
    const pick = (test) => who.filter((i) => test(rows[i]));
    const fits = (r) => !r.why && r.ok.has(name);
    let best = [pick((r) => r.extra && fits(r)), pick((r) => fits(r) && r.titles.has(name)), pick((r) => fits(r) && normal(r.iupacRaw ?? "") === name)].find((list) => list.length === 1)?.[0];
    if (best === undefined && who.length === 1) best = who[0];
    if (best === undefined && new Set(who.map((i) => rows[i].key.slice(0, 14))).size === 1 && !labels(name).any) {
      const plain = pick((r) => fits(r) && r.plain);
      if (plain.length === 1) best = plain[0];
    }
    if (best === undefined) shared.push(`${name}: ${who.map((i) => rows[i].title ?? rows[i].given[0]).join(" / ")}`);
    else if (fits(rows[best])) names.set(name, best);
  }
  const byId = new Map(rows.map((row, i) => [row.id, i]));
  for (const [name, cid] of Object.entries(POINTERS)) {
    const at = byId.get(String(cid));
    if (at === undefined || rows[at].why) throw new Error(`No usable molecule with CID ${cid} for "${name}"`);
    names.set(normal(name), at);
  }
  for (const name of LEFT_OUT) names.delete(normal(name));

  // Only what a name leads to goes in the file.
  const used = [...new Set(names.values())].sort((a, b) => a - b);
  const position = new Map(used.map((at, i) => [at, i]));
  const kept = used.map((at) => ({ ...rows[at], title: heading(rows[at].title) }));
  const file = await pack(kept, new Map([...names].map(([name, at]) => [name, position.get(at)])));
  writeFileSync(new URL("../data/molecules.bin", import.meta.url), file);
  console.log(`${kept.length} molecules, ${names.size} names, ${(file.length / 1e6).toFixed(1)} MB`);
  for (const [why, list] of [...dropped].sort((a, b) => b[1].length - a[1].length)) console.log(`  structures left out, ${why}: ${list.length} (${list.slice(0, 4).join("; ")})`);
  for (const [why, list] of [...refused].sort((a, b) => b[1].length - a[1].length)) console.log(`  names left out, ${why}: ${list.length}`);
  console.log(`  names left out, shared by different molecules: ${shared.length}`);
  // --report <folder>: every structure and name left out, to read through.
  const report = process.argv[process.argv.indexOf("--report") + 1];
  if (process.argv.includes("--report")) {
    mkdirSync(report, { recursive: true });
    writeFileSync(`${report}/shared.txt`, shared.join("\n"));
    writeFileSync(`${report}/structures.txt`, [...dropped].map(([why, list]) => `## ${why}\n${list.join("\n")}`).join("\n\n"));
    for (const [why, list] of refused) writeFileSync(`${report}/names ${why.replaceAll("/", " or ")}.txt`, list.join("\n"));
  }
}

await main();
