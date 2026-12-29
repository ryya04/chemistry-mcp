// SMILES in, one 3D shape out: every atom, hydrogens included, in ångströms.
import * as OCL from "openchemlib";
import { checkSmiles, ChemError, MAX_ATOMS } from "./chem.js";

const { Molecule, ConformerGenerator } = OCL;
const SEED = 7; // the same molecule always gets the same shape
const round = (n) => Math.round(n * 1000) / 1000;

// The axes a cloud of points is longest along, longest first (Jacobi).
function axes(points) {
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += p[i] * p[j];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 24; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(m[p][q]) < 1e-12) continue;
      const angle = 0.5 * Math.atan2(2 * m[p][q], m[q][q] - m[p][p]);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      for (let k = 0; k < 3; k++) {
        [m[k][p], m[k][q]] = [c * m[k][p] - s * m[k][q], s * m[k][p] + c * m[k][q]];
      }
      for (let k = 0; k < 3; k++) {
        [m[p][k], m[q][k]] = [c * m[p][k] - s * m[q][k], s * m[p][k] + c * m[q][k]];
        [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
      }
    }
  }
  const order = [0, 1, 2].sort((a, b) => m[b][b] - m[a][a]);
  const [x, y] = order.map((k) => [v[0][k], v[1][k], v[2][k]]);
  // The third axis is x cross y, never a mirror image: that would swap R and S.
  return [x, y, [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]];
}

// The R/S and E/Z the positions themselves say, read without the molecule's
// own record of them.
function stereoOf(shaped) {
  const mol = new Molecule(shaped.getAllAtoms(), shaped.getAllBonds());
  for (let i = 0; i < shaped.getAllAtoms(); i++) {
    mol.addAtom(shaped.getAtomicNo(i));
    mol.setAtomCharge(i, shaped.getAtomCharge(i));
    mol.setAtomMass(i, shaped.getAtomMass(i));
    mol.setAtomX(i, shaped.getAtomX(i));
    mol.setAtomY(i, shaped.getAtomY(i));
    mol.setAtomZ(i, shaped.getAtomZ(i));
  }
  for (let b = 0; b < shaped.getAllBonds(); b++) mol.setBondOrder(mol.addBond(shaped.getBondAtom(0, b), shaped.getBondAtom(1, b)), shaped.getBondOrder(b));
  mol.ensureHelperArrays(Molecule.cHelperCIP);
  return mol;
}

const TRIES = 6;

export function shapeOf(input) {
  let mol;
  try {
    mol = Molecule.fromSmiles(checkSmiles(input));
  } catch (error) {
    throw error instanceof ChemError ? error : new ChemError(`Invalid SMILES: ${error.message}`);
  }
  const heavy = mol.getAtoms();
  if (!mol.getAllAtoms()) throw new ChemError("Invalid SMILES: it has no atoms.");
  if (heavy > MAX_ATOMS) throw new ChemError(`This molecule has ${heavy} atoms besides hydrogen. The 3D view handles up to ${MAX_ATOMS}.`);
  mol.ensureHelperArrays(Molecule.cHelperCIP);
  const centres = [];
  const doubles = [];
  for (let i = 0; i < mol.getAllAtoms(); i++) if (mol.getAtomCIPParity(i)) centres.push([i, mol.getAtomCIPParity(i)]);
  for (let b = 0; b < mol.getAllBonds(); b++) if (mol.getBondCIPParity(b)) doubles.push([b, mol.getBondCIPParity(b)]);
  mol.addImplicitHydrogens();
  // A shape can come out as the mirror image at one centre. That would be a
  // different molecule, so it is checked and another one is tried.
  const faithful = (shaped) => {
    if (!centres.length && !doubles.length) return true;
    const said = stereoOf(shaped);
    return centres.every(([i, cip]) => said.getAtomCIPParity(i) === cip) && doubles.every(([b, cip]) => said.getBondCIPParity(b) === cip);
  };
  let shaped = new ConformerGenerator(SEED).getOneConformerAsMolecule(mol.getCompactCopy());
  if (!shaped) throw new ChemError("No 3D shape could be worked out for this structure.");
  if (!faithful(shaped)) {
    const more = new ConformerGenerator(SEED);
    more.initializeConformers(mol.getCompactCopy());
    shaped = undefined;
    for (let k = 0; k < TRIES && !shaped; k++) {
      const next = more.getNextConformerAsMolecule(null);
      if (!next) break;
      if (faithful(next)) shaped = next;
    }
    if (!shaped) throw new ChemError("No 3D shape with this structure's R/S and E/Z could be worked out.");
  }

  const n = shaped.getAllAtoms();
  const points = [];
  for (let i = 0; i < n; i++) points.push([shaped.getAtomX(i), shaped.getAtomY(i), shaped.getAtomZ(i)]);
  const centre = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / n);
  for (const p of points) for (let k = 0; k < 3; k++) p[k] -= centre[k];
  // Lying flat and wide, the way it would be put on a table to look at.
  const turn = n > 1 ? axes(points) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const atoms = points.map((p, i) => [shaped.getAtomLabel(i), ...turn.map((axis) => round(axis[0] * p[0] + axis[1] * p[1] + axis[2] * p[2]))]);
  const bonds = [];
  for (let b = 0; b < shaped.getAllBonds(); b++) bonds.push([shaped.getBondAtom(0, b), shaped.getBondAtom(1, b), shaped.getBondOrder(b) || 1]);
  return { atoms, bonds };
}
