import assert from "node:assert/strict";
import { test } from "node:test";
import { EXTRA, NOT_ONE_MOLECULE, POINTERS } from "../data/corrections.js";
import { analyse } from "../lib/chem.js";
import { createLookup } from "../lib/names.js";

const lookup = createLookup();
const formulaOf = (name) => analyse(lookup(name).smiles).formula;

test("everyday, brand, systematic and CAS names find the right molecule", () => {
  for (const [name, formula] of Object.entries({
    caffeine: "C8H10N4O2", Tylenol: "C8H9NO2", "table salt": "NaCl", water: "H2O", hydrogen: "H2", TNT: "C7H5N3O6",
    "vitamin C": "C6H8O6", "sulfuric acid": "H2SO4", benzene: "C6H6", THF: "C4H8O", "propan-2-ol": "C3H8O", "50-78-2": "C9H8O4",
    cholesterol: "C27H46O", "penicillin G": "C16H18N2O4S", ATP: "C10H16N5O13P3", "β-carotene": "C40H56", "  Ethyl   Acetate ": "C4H8O2",
  })) assert.equal(formulaOf(name), formula, name);
});

test("names carry their stereochemistry", () => {
  const labels = (name) => analyse(lookup(name).smiles).stereo.map((s) => JSON.stringify(s)).join();
  assert.match(labels("L-alanine"), /S/);
  assert.match(labels("D-alanine"), /R/);
  assert.match(labels("alanine"), /S/);
  assert.match(labels("L-cysteine"), /R/);
  assert.notEqual(labels("cis-2-butene"), labels("trans-2-butene"));
  for (const name of ["sucrose", "cocaine", "vitamin D3", "morphine", "nicotine"]) assert.deepEqual(analyse(lookup(name).smiles).warnings, [], name);
});

test("amides are drawn as amides", () => {
  const mol = analyse(lookup("amoxicillin").smiles);
  assert.ok(mol.groups.some((g) => /amide/i.test(g.name)));
  assert.deepEqual(mol.warnings, []);
});

test("the corrections win over the package", () => {
  for (const { name, names, formula, chembl } of EXTRA) {
    for (const each of [name, ...names]) assert.equal(lookup(each).source, `ChEMBL ${chembl}`, each);
    assert.equal(formulaOf(name), formula);
  }
  for (const [name, cid] of Object.entries(POINTERS)) assert.equal(lookup(name).source, `PubChem CID ${cid}`, name);
  for (const name of NOT_ONE_MOLECULE) assert.equal(lookup(name), undefined);
});

test("headings read like names, and odd input finds nothing", () => {
  assert.equal(lookup("L-alanine").name, "L-Alanine");
  assert.equal(lookup("caffeine").name, "Caffeine");
  assert.equal(lookup("penicillin g").name, "Penicillin G");
  for (const name of ["", " ", "\t5", "caffeine\t1", "flibbertium", "__proto__"]) assert.equal(lookup(name), undefined, name);
});
