import assert from "node:assert/strict";
import { test } from "node:test";
import { Molecule } from "openchemlib";
import { analyse, checkSmiles, ChemError } from "../lib/chem.js";

const names = (smiles) => analyse(smiles).groups.map((g) => g.name).sort();
const CHOLESTEROL = "C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C";
const PENICILLIN = "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O";
const MORPHINE = "CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O";

test("formula and molar mass", () => {
  for (const [smiles, formula, mass] of [
    ["CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "C8H10N4O2", 194.19],
    ["CC(=O)Oc1ccccc1C(=O)O", "C9H8O4", 180.16],
    [CHOLESTEROL, "C27H46O", 386.66],
    ["O", "H2O", 18.02], ["N", "NH3", 17.03], ["OS(=O)(=O)O", "H2SO4", 98.08],
    ["[Na+].[Cl-]", "NaCl", 58.44], ["[Na+].[OH-]", "NaOH", 40.0], ["[NH4+].[Cl-]", "NH4Cl", 53.49], ["O[N+](=O)[O-]", "HNO3", 63.01],
  ]) {
    const mol = analyse(smiles);
    assert.equal(mol.formula, formula);
    assert.ok(Math.abs(mol.mass - mass) < 0.011, `${formula}: ${mol.mass}`);
  }
});

test("R/S and E/Z", () => {
  assert.equal(analyse("C[C@H](N)C(=O)O").atoms[1].cip, "S"); // L-alanine
  assert.equal(analyse("C[C@@H](N)C(=O)O").atoms[1].cip, "R");
  assert.equal(analyse("C/C=C/C").bonds[1].ez, "E");
  assert.equal(analyse("C/C=C\\C").bonds[1].ez, "Z");
  assert.match(analyse("CC(N)C(=O)O").warnings[0], /1 stereocentre left open/);
  assert.match(analyse("CC=CC").warnings[0], /1 double bond left open/);
  assert.deepEqual(analyse(PENICILLIN).warnings, []);
});

// What is drawn, read back as a molecule, is the molecule that was asked for.
test("the finished drawing still shows the same stereoisomer", () => {
  const pad = (v, n) => String(v).padStart(n);
  for (const smiles of [CHOLESTEROL, PENICILLIN, MORPHINE, "C[C@H](N)C(=O)O", "C[C@@H](N)C(=O)O", "OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O", "C/C=C/C", "C/C=C\\C", "C[C@]12CC[C@H]3[C@H]([C@@H]1CC[C@@H]2O)CCC4=C3C=CC(=C4)O"]) {
    const { atoms, bonds } = analyse(smiles);
    const stereo = { up: 1, down: 6, cross: 3 };
    const molfile = ["", "", "", `${pad(atoms.length, 3)}${pad(bonds.length, 3)}  0  0  1  0  0  0  0  0999 V2000`,
      ...atoms.map((a) => `${pad(a.x.toFixed(4), 10)}${pad((-a.y).toFixed(4), 10)}${pad("0.0000", 10)} ${a.e.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`),
      ...bonds.map((b) => `${pad(b.a + 1, 3)}${pad(b.b + 1, 3)}${pad(b.o, 3)}${pad(stereo[b.s] ?? 0, 3)}`), "M  END"].join("\n");
    assert.equal(Molecule.fromMolfile(molfile).getIDCode(), Molecule.fromSmiles(smiles).getIDCode(), smiles);
  }
});

test("functional groups", () => {
  for (const [smiles, expected] of [
    ["CCO", ["Alcohol"]], ["Oc1ccccc1", ["Benzene ring", "Phenol"]], ["CCOCC", ["Ether"]], ["C1CO1", ["Epoxide"]],
    ["CC(=O)Oc1ccccc1C(=O)O", ["Benzene ring", "Carboxylic acid", "Ester"]],
    ["CN1C=NC2=C1C(=O)N(C(=O)N2C)C", ["Amide", "Imidazole ring", "Urea"]],
    [PENICILLIN, ["Amide", "Benzene ring", "Carboxylic acid", "Thioether", "β-Lactam"]],
    ["CC(C)=O", ["Ketone"]], ["CC=O", ["Aldehyde"]], ["CC(=O)[O-]", ["Carboxylate"]], ["CC(=O)Cl", ["Acyl halide"]],
    ["CC(=O)OC(C)=O", ["Acid anhydride"]], ["O=C1CCCO1", ["Lactone"]], ["O=C1CCC(=O)N1", ["Imide"]], ["COC(=O)N", ["Carbamate"]],
    ["CN", ["Primary amine"]], ["CNC", ["Secondary amine"]], ["CN(C)C", ["Tertiary amine"]], ["C[N+](C)(C)C", ["Ammonium"]],
    ["CC#N", ["Nitrile"]], ["C[N+](=O)[O-]", ["Nitro"]], ["CC=NC", ["Imine"]], ["CS", ["Thiol"]], ["CSSC", ["Disulfide"]],
    ["CS(C)=O", ["Sulfoxide"]], ["CS(C)(=O)=O", ["Sulfone"]], ["CS(N)(=O)=O", ["Sulfonamide"]], ["COP(=O)(O)O", ["Phosphate"]],
    ["CCBr", ["Alkyl halide"]], ["Clc1ccccc1", ["Aryl halide", "Benzene ring"]], ["C=C", ["Alkene"]], ["C#C", ["Alkyne"]],
    ["COC(C)OC", ["Acetal"]], ["O=C=O", []], ["CC", []], ["c1ccncc1", ["Pyridine ring"]], ["c1cc[nH]c1", ["Pyrrole ring"]],
  ]) assert.deepEqual(names(smiles), expected.sort(), smiles);
});

test("hydrogen gas is two atoms, and only when it stands alone", () => {
  assert.equal(analyse("[HH]").formula, "H2");
  assert.equal(analyse("[HH].[Pd]").atoms.length, 3);
  assert.equal(analyse("C[HH]").formula, analyse("C").formula);
});

test("aluminium keeps exactly the hydrogens it is written with", () => {
  for (const [smiles, formula] of [
    ["[Al]", "Al"], ["[AlH3]", "AlH3"], ["[H][Al]([H])[H]", "AlH3"], ["[Li+].[H][Al-]([H])([H])[H]", "AlLiH4"], ["[AlH4-].[Li+]", "AlLiH4"],
    ["[H][Al](CC(C)C)CC(C)C", "C8H19Al"], ["[Al].[AlH3]", "Al2H3"], ["[27AlH3]", "AlH3"], ["C[Al](C)C", "C3H9Al"], ["Cl[Al](Cl)Cl", "AlCl3"],
  ]) assert.equal(analyse(smiles).formula, formula, smiles);
});

test("broken input is refused with a reason", () => {
  for (const [smiles, why] of [
    ["C1CC1(", /unclosed/], ["CC)", /unmatched/], ["C1CC", /never closed/], ["hello", /unexpected/], ["", /empty/], ["CC>>CO", /one molecule/],
    ["CC=", /ends in a bond/], ["C(C)(C)(C)(C)C", /has 5 bonds/], ["C".repeat(151), /up to 150/], ["[Xx]", /Invalid/],
  ]) assert.throws(() => analyse(smiles), (e) => e instanceof ChemError && why.test(e.message), smiles);
  assert.equal(checkSmiles(" CCO "), "CCO");
});
