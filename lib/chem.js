// SMILES in, everything the drawing and the assistant need out.
import * as OCL from "openchemlib";
import { findGroups } from "./groups.js";

OCL.Resources.registerFromNodejs();
const { Molecule } = OCL;

export const MAX_ATOMS = 150;
const MAX_SMILES = 2000;

// Something about the request the assistant can fix.
export class ChemError extends Error {}

// OpenChemLib repairs some broken SMILES without saying so ("C1CC1(" becomes
// cyclopropane), so the grammar is checked first.
export function checkSmiles(input) {
  const s = String(input ?? "").trim();
  if (!s) throw new ChemError("The SMILES is empty.");
  if (s.length > MAX_SMILES) throw new ChemError(`The SMILES is longer than ${MAX_SMILES} characters.`);
  if (s.includes(">")) throw new ChemError("That is a reaction SMILES. Give one molecule.");
  const bad = (why, at) => new ChemError(`Invalid SMILES: ${why}${at === undefined ? "" : ` at position ${at + 1}`}.`);
  const token = /\[[^[\]]+\]|Br|Cl|[BCNOPSFI]|[bcnops]|%\d\d|\d|[-=#$:/\\~]|[().]/y;
  const open = [];
  const rings = new Set();
  let previous = "";
  while (token.lastIndex < s.length) {
    const at = token.lastIndex;
    const match = token.exec(s);
    if (!match) throw bad(`unexpected "${s[at]}"`, at);
    const t = match[0];
    const bond = /^[-=#$:/\\~]$/;
    if (t === "(") {
      if (!previous || previous === "(" || previous === "." || bond.test(previous)) throw bad("a branch with no atom before it", at);
      open.push(at);
    } else if (t === ")") {
      if (!open.length) throw bad('unmatched ")"', at);
      if (previous === "(" || bond.test(previous)) throw bad("an unfinished branch", at);
      open.pop();
    } else if (/^%?\d+$/.test(t)) {
      if (!previous || previous === "(" || previous === ")" || previous === ".") throw bad("a ring number with no atom before it", at);
      const n = Number(t.replace("%", ""));
      if (!rings.delete(n)) rings.add(n);
    } else if (bond.test(t) && bond.test(previous)) throw bad("two bonds in a row", at);
    previous = t;
  }
  if (open.length) throw bad('unclosed "("', open[0]);
  if (rings.size) throw bad(`ring ${[...rings].join(", ")} is never closed`);
  if (/[-=#$:/\\~.]$/.test(s)) throw bad("it ends in a bond with no atom");
  return s;
}

const MAX_VALENCE = { B: 3, C: 4, N: 3, O: 2, F: 1 };

function graphOf(mol) {
  const atoms = [];
  const nbr = [];
  const n = mol.getAllAtoms();
  for (let i = 0; i < n; i++) {
    atoms.push({
      e: mol.getAtomLabel(i),
      x: mol.getAtomX(i),
      y: mol.getAtomY(i),
      q: mol.getAtomCharge(i),
      h: mol.getImplicitHydrogens(i),
      iso: mol.getAtomMass(i),
      arom: mol.isAromaticAtom(i),
    });
    nbr.push([]);
  }
  const bonds = [];
  for (let b = 0; b < mol.getAllBonds(); b++) {
    const [from, to] = [mol.getBondAtom(0, b), mol.getBondAtom(1, b)];
    const type = mol.getBondType(b);
    const bond = { a: from, b: to, o: mol.getBondOrder(b), arom: mol.isAromaticBond(b) };
    if (type === Molecule.cBondTypeUp) bond.s = "up";
    else if (type === Molecule.cBondTypeDown) bond.s = "down";
    else if (type === Molecule.cBondTypeCross) bond.s = "cross";
    bonds.push(bond);
    nbr[from].push({ to, o: bond.o, arom: bond.arom, bond: b });
    nbr[to].push({ to: from, o: bond.o, arom: bond.arom, bond: b });
  }
  const set = mol.getRingSet();
  const rings = [];
  for (let r = 0; r < set.getSize(); r++) rings.push({ atoms: [...set.getRingAtoms(r)], arom: set.isAromatic(r) });
  return { atoms, bonds, nbr, rings };
}

// A wedge on a ring bond is hard to read. Where that is where it landed, the
// centre's hydrogen is drawn to carry the wedge instead.
function showRingHydrogens(mol) {
  const centres = new Set();
  for (let b = 0; b < mol.getAllBonds(); b++) {
    const type = mol.getBondType(b);
    if (type !== Molecule.cBondTypeUp && type !== Molecule.cBondTypeDown) continue;
    const atom = mol.getBondAtom(0, b);
    if (mol.isRingBond(b) && mol.getImplicitHydrogens(atom) === 1) centres.add(atom);
  }
  if (!centres.size) return;
  for (const i of centres) mol.addImplicitHydrogens(i);
  mol.ensureHelperArrays(Molecule.cHelperCIP);
  mol.inventCoordinates({ keepHydrogens: true });
  mol.ensureHelperArrays(Molecule.cHelperCIP);
}

const swap = (b) => b.s === "up" ? "down" : b.s === "down" ? "up" : b.s;

// Stretches side chains away from the rest. A branch is reflected across the
// bond that holds it; its own wedges flip with it, so the molecule is the same.
function unfold({ atoms, bonds, nbr, rings }) {
  const ringBonds = new Set(rings.flatMap((r) => r.atoms.map((a, i) => [a, r.atoms[(i + 1) % r.atoms.length]].sort((x, y) => x - y).join())));
  const branch = (from, into) => {
    const seen = new Set([from, into]);
    const stack = [into];
    while (stack.length) for (const n of nbr[stack.pop()]) if (!seen.has(n.to)) seen.add(n.to), stack.push(n.to);
    seen.delete(from);
    return seen;
  };
  const moves = [];
  for (const b of bonds) {
    if (b.o !== 1 || ringBonds.has([b.a, b.b].sort((x, y) => x - y).join()) || nbr[b.a].length < 2 || nbr[b.b].length < 2) continue;
    const [one, two] = [branch(b.a, b.b), branch(b.b, b.a)];
    moves.push(one.size <= two.size ? { from: b.a, into: b.b, part: one } : { from: b.b, into: b.a, part: two });
  }
  const reflect = ({ from, into, part }) => {
    const [o, e] = [atoms[from], atoms[into]];
    const d = Math.hypot(e.x - o.x, e.y - o.y) || 1;
    const [ux, uy] = [(e.x - o.x) / d, (e.y - o.y) / d];
    return new Map([...part].map((i) => {
      const [x, y] = [atoms[i].x - o.x, atoms[i].y - o.y];
      const along = 2 * (x * ux + y * uy);
      return [i, { x: o.x + along * ux - x, y: o.y + along * uy - y }];
    }));
  };
  const spread = (part, moved) => {
    let sum = 0;
    for (const i of part) {
      const p = moved?.get(i) ?? atoms[i];
      atoms.forEach((q, j) => {
        if (part.has(j)) return;
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        sum += d - (d < 0.8 ? 40 : d < 1.2 ? 1 : 0);
      });
    }
    return sum / (part.size * (atoms.length - part.size));
  };
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const move of moves) {
      const moved = reflect(move);
      if (spread(move.part, moved) <= spread(move.part) + 0.05) continue;
      for (const [i, p] of moved) Object.assign(atoms[i], p);
      for (const b of bonds) if (move.part.has(b.a)) b.s = swap(b);
      changed = true;
    }
    if (!changed) break;
  }
}

// A drawn ring hydrogen goes in whichever gap between the three other bonds
// has the most room. As long as it carries the only wedge there, all three gaps
// mean the same.
function placeHydrogens({ atoms, bonds, nbr }) {
  atoms.forEach((h, i) => {
    if (h.e !== "H" || nbr[i].length !== 1) return;
    const c = nbr[i][0].to;
    const others = nbr[c].map((n) => n.to).filter((j) => j !== i);
    if (others.length !== 3) return;
    const wedges = bonds.filter((b) => b.a === c && (b.s === "up" || b.s === "down"));
    if (wedges.length !== 1 || wedges[0].b !== i) return;
    const angles = others.map((j) => Math.atan2(atoms[j].y - atoms[c].y, atoms[j].x - atoms[c].x)).sort((a, b) => a - b);
    let best;
    angles.forEach((a, k) => {
      const width = (k < 2 ? angles[k + 1] : angles[0] + 2 * Math.PI) - a;
      if (width > Math.PI * 0.98) return;
      const turn = a + width / 2;
      const [x, y] = [atoms[c].x + 0.75 * Math.cos(turn), atoms[c].y + 0.75 * Math.sin(turn)];
      const room = Math.min(2, ...atoms.flatMap((o, j) => (j === i || j === c ? [] : [Math.hypot(o.x - x, o.y - y)])));
      if (!best || room > best.room + 0.02) best = { room, x, y };
    });
    if (best) Object.assign(h, { x: best.x, y: best.y });
  });
}

function checkValence({ atoms, nbr }) {
  atoms.forEach((a, i) => {
    const max = MAX_VALENCE[a.e];
    if (max === undefined) return;
    const used = nbr[i].reduce((sum, b) => sum + b.o, 0) + a.h;
    // N+ and O+ take one more bond, B- one more, C+ and C- one fewer.
    const allowed = a.e === "C" ? max - Math.abs(a.q) : a.e === "B" ? max - a.q : max + a.q;
    if (used > allowed) throw new ChemError(`Invalid structure: ${a.e} (atom ${i + 1}) has ${used} bonds, and can have ${Math.max(allowed, 0)}.`);
  });
}

// Four fused rings, 6-6-6-5: drawn by custom with the five-membered ring at
// the upper right.
function steroidRings(rings) {
  const fused = (a, b) => a !== b && a.atoms.filter((i) => b.atoms.includes(i)).length === 2;
  for (const d of rings.filter((r) => r.atoms.length === 5)) {
    for (const c of rings.filter((r) => r.atoms.length === 6 && fused(r, d))) {
      for (const b of rings.filter((r) => r.atoms.length === 6 && fused(r, c) && !fused(r, d))) {
        const a = rings.find((r) => r.atoms.length === 6 && r !== c && fused(r, b) && !fused(r, c));
        if (a) return { a, d };
      }
    }
  }
}

// Turns the drawing the way a textbook would: ring and chain bonds upright or
// at 30 degrees, the long side across the page. Mirroring the page flips every
// wedge, so the molecule itself does not change.
function orient({ atoms, bonds, rings }) {
  if (atoms.length < 2) return;
  const steroid = steroidRings(rings);
  // A lone sugar ring goes with its O at the upper right and C1 at the right.
  const sugars = rings.filter((ring) => ring.atoms.length === 6 && !ring.arom && ring.atoms.filter((i) => atoms[i].e === "O").length === 1 && ring.atoms.filter((i) => atoms[i].e === "C").length === 5);
  const sugar = !steroid && rings.length === 1 && sugars[0];
  const sugarO = sugar && sugar.atoms.find((i) => atoms[i].e === "O");
  const anomeric = sugar && sugar.atoms.find((i) => {
    const o = bonds.flatMap((b) => (b.a === i ? [b.b] : b.b === i ? [b.a] : [])).filter((j) => atoms[j].e === "O");
    return o.length === 2 && o.includes(sugarO);
  });
  const middle = (ring, p) => ring.atoms.reduce((s, i) => [s[0] + p[i][0] / ring.atoms.length, s[1] + p[i][1] / ring.atoms.length], [0, 0]);
  let best;
  // Every turn that stands some bond upright or at 30 degrees.
  const tilt = (b) => (Math.atan2(atoms[b.b].y - atoms[b.a].y, atoms[b.b].x - atoms[b.a].x) * 180) / Math.PI;
  const offsets = [...new Set(bonds.map((b) => Math.round((((30 - tilt(b)) % 60) + 60) % 60) % 60))].sort((a, b) => a - b);
  const straight = bonds.length > 0 && bonds.every((b) => Math.abs((((tilt(b) - tilt(bonds[0])) % 180) + 270) % 180 - 90) < 2);
  const turns = straight ? [-tilt(bonds[0]), 180 - tilt(bonds[0])] : offsets.flatMap((o) => [0, 1, 2, 3, 4, 5].map((k) => o + 60 * k));
  const inRing = new Set(rings.flatMap((ring) => ring.atoms));
  for (const mirror of steroid || (sugar && anomeric !== undefined) ? [1, -1] : [1]) {
    for (const [k, turn] of (turns.length ? turns : [0]).entries()) {
      const angle = (turn * mirror * Math.PI) / 180;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const p = atoms.map((a) => [a.x * c - a.y * mirror * s, a.x * s + a.y * mirror * c]);
      const xs = p.map((q) => q[0]);
      const ys = p.map((q) => q[1]);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      const upright = bonds.filter((b) => {
        const t = ((Math.atan2(p[b.b][1] - p[b.a][1], p[b.b][0] - p[b.a][0]) * 180) / Math.PI + 360) % 60;
        return Math.abs(t - 30) < 4;
      }).length;
      let score = (3 * upright) / Math.max(bonds.length, 1) + (2 * (w - h)) / (w + h);
      // Otherwise: heteroatoms to the right and up, and as little turning as possible.
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      const hetero = atoms.flatMap((a, i) => (a.e === "C" || a.e === "H" ? [] : [i]));
      if (hetero.length) score += (0.2 * hetero.reduce((sum, i) => sum + (p[i][0] - cx) - 0.5 * (p[i][1] - cy), 0)) / (hetero.length * (w + h));
      score -= k * 1e-4;
      if (steroid) {
        const [a, d] = [middle(steroid.a, p), middle(steroid.d, p)];
        const t = (Math.atan2(a[1] - d[1], d[0] - a[0]) * 180) / Math.PI; // up is positive
        // The methyls where rings meet point up.
        const up = bonds.reduce((sum, b) => {
          const [ringEnd, end] = inRing.has(b.a) ? [b.a, b.b] : [b.b, b.a];
          const fusion = inRing.has(ringEnd) && !inRing.has(end) && rings.filter((ring) => ring.atoms.includes(ringEnd)).length > 1;
          return fusion && atoms[end].e === "C" ? sum + Math.sign(p[ringEnd][1] - p[end][1]) : sum;
        }, 0);
        score = (3 * upright) / bonds.length - Math.abs(t - 20) / 15 + 2 * up;
      }
      if (sugar && anomeric !== undefined) {
        const [mx, my] = middle(sugar, p);
        const [[ox, oy], [ax, ay]] = [p[sugarO], p[anomeric]];
        score = (3 * upright) / bonds.length + 2 * (ox - mx + ax - mx) + (my - oy) + (ay - my);
      }
      if (!best || score > best.score + 1e-9) best = { score, p, mirror };
    }
  }
  atoms.forEach((a, i) => ([a.x, a.y] = best.p[i]));
  if (best.mirror < 0) for (const b of bonds) b.s = swap(b);
}

const round = (n, d) => Number(n.toFixed(d));

export function analyse(input) {
  input = input.replace(/(^|\.)\[HH\](?=\.|$)/g, "$1[H][H]"); // OpenChemLib reads a lone [HH] as one atom
  const source = checkSmiles(input);
  let mol;
  try {
    mol = Molecule.fromSmiles(source);
  } catch (error) {
    throw new ChemError(`Invalid SMILES: ${error.message}`);
  }
  if (!mol.getAllAtoms()) throw new ChemError("Invalid SMILES: it has no atoms.");
  // OpenChemLib gives a bracket Al hydrogens that the SMILES does not have.
  // Each Al is matched to its own token; with [H] atoms written out, their
  // count already is what OpenChemLib would add, so nothing is touched.
  if (source.includes("Al]") || /\[\d*Al[+-]/.test(source)) {
    const tokens = [...source.matchAll(/\[\d*Al(H\d*)?(?:[+-]+\d*)?\]/g)];
    const atoms = Array.from({ length: mol.getAllAtoms() }, (_, i) => i).filter((i) => mol.getAtomicNo(i) === 13);
    if (!source.includes("[H]") && tokens.length === atoms.length) atoms.forEach((i, k) => !tokens[k][1] && mol.setAtomAbnormalValence(i, mol.getOccupiedValence(i)));
  }
  const formula = mol.getMolecularFormula();
  mol.ensureHelperArrays(Molecule.cHelperCIP);
  const smiles = mol.toIsomericSmiles();
  const heavy = mol.getAtoms();
  if (heavy > MAX_ATOMS) throw new ChemError(`This molecule has ${heavy} atoms besides hydrogen. The drawing handles up to ${MAX_ATOMS}.`);
  showRingHydrogens(mol);
  const g = graphOf(mol);
  checkValence(g);

  const warnings = [];
  const stereo = [];
  let openAtoms = 0;
  let openBonds = 0;
  g.atoms.forEach((a, i) => {
    const cip = mol.getAtomCIPParity(i);
    if (cip === Molecule.cAtomCIPParityRorM) a.cip = "R";
    else if (cip === Molecule.cAtomCIPParitySorP) a.cip = "S";
    if (a.cip) stereo.push(`${a.e}${i + 1} ${a.cip}`);
    // Amine N flips between both forms and phosphate P swaps its H, so
    // neither is a choice someone forgot to make.
    else if (a.e !== "N" && a.e !== "P" && mol.getAtomParity(i) === Molecule.cAtomParityUnknown) openAtoms++;
  });
  g.bonds.forEach((b, i) => {
    const cip = mol.getBondCIPParity(i);
    if (cip === 1 || cip === 2) {
      b.ez = cip === 1 ? "E" : "Z";
      stereo.push(`${g.atoms[b.a].e}${b.a + 1}=${g.atoms[b.b].e}${b.b + 1} ${b.ez}`);
    } else if (b.o === 2 && mol.getBondParity(i) === 3) openBonds++;
  });
const count = (n, what) => `${n} ${what}${n > 1 ? "s" : ""}`;
  if (openAtoms) warnings.push(`${count(openAtoms, "stereocentre")} left open: this structure does not say R or S there.`);
  if (openBonds) warnings.push(`${count(openBonds, "double bond")} left open: this structure does not say E or Z there.`);

  const groups = findGroups(g);
  unfold(g);
  placeHydrogens(g);
  orient(g);
  const parts = mol.getFragments().length;
  return {
    smiles,
    formula: hill(formula.formula),
    charge: g.atoms.reduce((sum, a) => sum + a.q, 0),
    mass: round(formula.relativeWeight, 2),
    parts,
    stereo,
    warnings,
    groups,
    atoms: g.atoms.map(({ e, x, y, q, h, iso, cip }) => ({
      e, x: round(x, 3), y: round(y, 3), ...(q && { q }), ...(h && { h }), ...(iso && { iso }), ...(cip && { cip }),
    })),
    bonds: g.bonds.map(({ a, b, o, s, ez }) => ({ a, b, o, ...(s && { s }), ...(ez && { ez }) })),
    rings: g.rings.map((r) => ({ atoms: r.atoms, ...(r.arom && { arom: true }) })),
  };
}

const NONMETALS = ["H", "B", "Si", "P", "As", "S", "Se", "I", "Br", "N", "Cl", "O", "F"];

// Carbon compounds in Hill order (C, H, then A to Z). Others the way they are
// usually written: NaCl, H2SO4, NH3, NaOH.
function hill(formula) {
  const counts = new Map();
  for (const [, e, n] of formula.matchAll(/([A-Z][a-z]?)(\d*)/g)) counts.set(e, (counts.get(e) ?? 0) + Number(n || 1));
  const keys = [...counts.keys()].sort();
  const has = (e) => counts.has(e);
  let order;
  if (has("C")) order = ["C", "H", ...keys.filter((k) => k !== "C" && k !== "H")];
  else {
    const metals = keys.filter((k) => !NONMETALS.includes(k) && k !== "D");
    order = [...metals, ...(has("D") ? ["D"] : []), ...NONMETALS];
    const after = metals.length && has("O") && keys.length === metals.length + 2 ? "O" : !has("O") && ["N", "P", "As", "B", "Si"].find(has);
    if (has("H") && after) {
      order = order.filter((k) => k !== "H");
      order.splice(order.indexOf(after) + 1, 0, "H");
    }
  }
  return order.filter(has).map((k) => k + (counts.get(k) > 1 ? counts.get(k) : "")).join("");
}
