import assert from "node:assert/strict";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { Molecule } from "openchemlib";
import { analyse, ChemError } from "../lib/chem.js";
import { shapeOf } from "../lib/shape.js";
import { createShaper } from "../lib/shaper.js";

const MORPHINE = "CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O";
const PENICILLIN = "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O";
const distance = (p, q) => Math.hypot(p[1] - q[1], p[2] - q[2], p[3] - q[3]);
const spread = ({ atoms }, k) => Math.max(...atoms.map((a) => a[k])) - Math.min(...atoms.map((a) => a[k]));

// Reads the shape back as a molecule, taking its stereochemistry from the 3D positions alone.
function reread({ atoms, bonds }) {
  const mol = new Molecule(atoms.length, bonds.length);
  for (const [e, x, y, z] of atoms) {
    const i = mol.addAtom(Molecule.getAtomicNoFromLabel(e));
    mol.setAtomX(i, x);
    mol.setAtomY(i, y);
    mol.setAtomZ(i, z);
  }
  for (const [a, b, order] of bonds) mol.setBondOrder(mol.addBond(a, b), order);
  return mol.toIsomericSmiles();
}

test("every atom is placed, hydrogens included, at believable distances", () => {
  const ethanol = shapeOf("CCO");
  assert.deepEqual(ethanol.atoms.map((a) => a[0]).join(""), "CCOHHHHHH");
  assert.equal(ethanol.bonds.length, 8);
  for (const [a, b] of ethanol.bonds) {
    const d = distance(ethanol.atoms[a], ethanol.atoms[b]);
    assert.ok(d > 0.8 && d < 1.6, `bond of ${d} Å`);
  }
  assert.deepEqual(shapeOf("C=O").bonds[0], [0, 1, 2]);
  assert.equal(shapeOf("[Na+]").atoms.length, 1);
});

test("it lies wide and flat, and comes out the same each time", () => {
  const aspirin = shapeOf("CC(=O)Oc1ccccc1C(=O)O");
  assert.ok(spread(aspirin, 1) >= spread(aspirin, 2) && spread(aspirin, 2) >= spread(aspirin, 3));
  assert.deepEqual(shapeOf("CC(=O)Oc1ccccc1C(=O)O"), aspirin);
  const centre = [1, 2, 3].map((k) => aspirin.atoms.reduce((sum, a) => sum + a[k], 0) / aspirin.atoms.length);
  for (const c of centre) assert.ok(Math.abs(c) < 0.01);
});

test("R and S survive the trip into 3D", () => {
  // Morphine's first shape comes out wrong at two centres, and is passed over.
  for (const smiles of ["C[C@H](N)C(=O)O", "C[C@@H](N)C(=O)O", MORPHINE, PENICILLIN, "C/C=C/C", "C/C=C\\C"]) {
    assert.equal(reread(shapeOf(smiles)), analyse(smiles).smiles, smiles);
  }
});

test("what cannot be shaped says why", () => {
  assert.throws(() => shapeOf("C1CC1("), ChemError);
  assert.throws(() => shapeOf("C".repeat(151)), /up to 150/);
});

test("a shape that takes too long is given up on, and the next one still works", async () => {
  const hold = setTimeout(() => {}, 30000); // the worker does not keep Node alive
  const shape = createShaper();
  const slow = "C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C";
  await assert.rejects(createShaper({ timeoutMs: 1 })(slow), (error) => error instanceof ChemError && /too long/.test(error.message));
  assert.equal((await shape("O")).atoms.length, 3);
  assert.equal(await shape("O"), await shape("O")); // kept
  await assert.rejects(shape("C1CC1("), ChemError);
  clearTimeout(hold);
});

test("where no worker can start, the work is done in place", async () => {
  const missing = createShaper({ worker: () => new Worker(new URL("./no-such-file.js", import.meta.url)) });
  assert.equal((await missing("CCO")).atoms.length, 9);
  const refused = createShaper({ worker: () => { throw new Error("no threads here"); } });
  assert.equal((await refused("CCO")).atoms.length, 9);
});
