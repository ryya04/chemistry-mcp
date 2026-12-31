// Draws one structure from the package and says whether it can be trusted:
// used by build-names.js, in worker threads, for every row.
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { analyse } from "../lib/chem.js";

// "C2H6O" as sorted element counts, with D and T counted as H.
export const counts = (formula) => {
  const n = new Map();
  for (const [, e, k] of formula.replace(/[+-]\d*$/, "").matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    const el = e === "D" || e === "T" ? "H" : e;
    n.set(el, (n.get(el) ?? 0) + Number(k || 1));
  }
  return [...n].sort().join();
};

const NONMETALS = new Set(["H", "He", "B", "C", "N", "O", "F", "Ne", "Si", "P", "S", "Cl", "Ar", "As", "Se", "Br", "Kr", "Te", "I", "Xe", "At", "Rn"]);
const NOBLE = new Set(["He", "Ne", "Ar", "Kr", "Xe", "Rn"]);
// Bonds each atom should have. Fewer means a radical the package did not
// intend: its SMILES lost hydrogens. N and O are left out (NO, NO2, TEMPO).
const BONDS = { C: { 0: [4], 1: [3], "-1": [3] }, B: { 0: [3], "-1": [4] }, Al: { 0: [3], "-1": [4] }, Si: { 0: [4] }, Ge: { 0: [4] }, Sn: { 0: [2, 4] } };

// Either { why } for a structure to leave out, or what the name rules need:
// R, S, E, Z counts, open stereo, charge and the number of waters.
export function check(smiles, formula) {
  let mol;
  try {
    mol = analyse(smiles);
  } catch (error) {
    return { why: error.message.replace(/\d+/g, "N").slice(0, 60) };
  }
  if (counts(mol.formula) !== counts(formula)) return { why: "formula differs" };
  const { atoms, bonds } = mol;
  const valence = atoms.map((a) => a.h ?? 0);
  const part = atoms.map((_, i) => i);
  const find = (i) => (part[i] === i ? i : (part[i] = find(part[i])));
  for (const b of bonds) {
    valence[b.a] += b.o;
    valence[b.b] += b.o;
    part[find(b.a)] = find(b.b);
  }
  const parts = new Map();
  atoms.forEach((a, i) => parts.set(find(i), [...(parts.get(find(i)) ?? []), i]));
  const fragments = [...parts.values()].map((list) => {
    const charge = list.reduce((sum, i) => sum + (atoms[i].q ?? 0), 0);
    const lone = list.length === 1 && !valence[list[0]] ? atoms[list[0]].e : "";
    return {
      charge,
      lone,
      metal: lone && !charge && !NONMETALS.has(lone),
      water: list.length === 1 && atoms[list[0]].e === "O" && atoms[list[0]].h === 2 && !charge,
      // A ligand a neutral metal can sit beside: no charge, no acidic H.
      ligand: !charge && !lone && list.every((i) => !(atoms[i].h && ["O", "S", "N", "F", "Cl", "Br", "I"].includes(atoms[i].e))),
    };
  });
  const charge = fragments.reduce((sum, f) => sum + f.charge, 0);
  if (atoms.length > 1) {
    for (const [i, a] of atoms.entries()) {
      const allowed = BONDS[a.e]?.[a.q ?? 0];
      if (allowed && valence[i] && !allowed.includes(valence[i])) return { why: "an atom is missing bonds" };
      // The azide the package writes as [N]N=[N-], ethylarsine as CC[As].
      if (["N", "P", "As", "S", "Se"].includes(a.e) && !a.q && valence[i] === 1) return { why: "an atom is missing bonds" };
    }
  }
  if (fragments.length > 1) {
    if (charge) return { why: "charges do not balance" };
    if (fragments.some((f) => f.lone && !f.charge && !f.metal && !NOBLE.has(f.lone))) return { why: "loose atoms" };
    const metals = fragments.filter((f) => f.metal);
    if (metals.length && metals.length < fragments.length && fragments.some((f) => !f.metal && !f.ligand)) return { why: "metal beside an acid, water or ion" };
  }
  const tally = (letter) => mol.stereo.filter((s) => s.endsWith(` ${letter}`)).length;
  const open = (what) => Number(mol.warnings.find((w) => w.includes(what))?.match(/^\d+/)?.[0] ?? 0);
  return { R: tally("R"), S: tally("S"), E: tally("E"), Z: tally("Z"), openAtoms: open("stereocentre"), openBonds: open("double bond"), charge, parts: fragments.length, waters: fragments.filter((f) => f.water).length };
}

if (!isMainThread) parentPort.postMessage(workerData.map(([smiles, formula]) => check(smiles, formula)));
