import assert from "node:assert/strict";
import { test } from "node:test";
import { EXTRA, LEFT_OUT, POINTERS } from "../data/corrections.js";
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
  // Vitamin D3 has S at the carbon with the OH; its 3-epimer has R there.
  const d3 = analyse(lookup("vitamin D3").smiles);
  const carbinol = d3.bonds.flatMap((b) => (d3.atoms[b.a].e === "O" ? [b.b] : d3.atoms[b.b].e === "O" ? [b.a] : []))[0];
  assert.equal(d3.atoms[carbinol].cip, "S");
});

// The package's synonym lists are loose. Each of these once drew a different
// molecule: now it draws the right one, or the name is left out.
test("a doubtful name is left out, not guessed", () => {
  const is = (name, formula, check = () => true) => {
    const found = lookup(name);
    assert.ok(found, name);
    const mol = analyse(found.smiles);
    assert.equal(mol.formula, formula, name);
    assert.ok(check(mol, found), name);
  };
  is("sulfur", "S8");
  is("624-48-6", "C6H8O4", (mol) => mol.stereo.join().endsWith("Z")); // dimethyl maleate, not fumarate
  is("manganese sulfate", "MnSO4");
  is("gypsum", "CaH4SO6");
  const serine = lookup("boc-l-ser-oh"); // once Boc-D-serine: now L, or left out
  assert.ok(!serine || analyse(serine.smiles).stereo.join().endsWith("S"));
  is("(r)-(-)-2-amino-2-phenylethanol", "C8H11NO", (mol) => mol.stereo.join().endsWith("R"));
  is("acetate", "C2H3O2", (mol) => mol.charge === -1); // the ion, not acetic acid
  is("sulfate", "SO4", (mol) => mol.charge === -2);
  is("aluminium", "Al");
  is("acetaldehyde-d4", "C2D4O");
  is("trans-decalin", "C10H18");
  is("guanine", "C5H5N5O", (mol, found) => /NC1=O/.test(found.smiles)); // the ring H beside the C=O
  is("clozapine", "C18H19ClN4", (mol, found) => found.smiles.includes("Nc3ccccc32"));
  is("trans-2-butene", "C4H8", (mol) => mol.stereo.join().endsWith("E"));
  is("3-hexene", "C6H12", (mol, found) => !/cis|trans/i.test(found.name));
  is("l-lactic acid", "C3H6O3", (mol) => mol.stereo.length === 1);
  for (const name of [
    "L-glucose", "L-xylose", "d-treitol", "d-epinephrine", "levomethorphan", // on the mirror image, or on a structure without R/S
    "polyethylene", "polystyrene", "PEG", "silicone", "bakelite", "polymer", // polymers
    "PCC", "la", "sn", "EDC", // short names with another meaning
    "carboplatin", "Fe3O4", "silver phosphate", "sodium cyanoborohydride", "tributyltin hydride", "lithium nitride", // structures the package has wrong
    "morphine sulfate", "oxycodone hcl", "lithium bicarbonate", "cocaine hydrochloride", "ricinoleic acid", // a salt or isomer the package has wrong
    "(-)-borneol", "benztropine mesylate", "dextrorphan", "metoprolol succinate", "aminoacetate", "aluminium(iii) hydride", "boc-d-3,4-dichlorophenylalanine",
    "dichloroethylene", "chlorophenol", "glucosamine", "tartrate", "azide", "dibal", "d-2-amino-3-indolepropionic acid",
    "magnesium chloride hexahydrate", "trans-3-hexene", "glutamate", "carbon", "percocet", "DNA", "gulose", "3-epivitamin D3",
  ]) assert.equal(lookup(name), undefined, name);
});

test("amides are drawn as amides", () => {
  const mol = analyse(lookup("amoxicillin").smiles);
  assert.ok(mol.groups.some((g) => /amide/i.test(g.name)));
  assert.deepEqual(mol.warnings, []);
  const groups = (name) => analyse(lookup(name).smiles).groups.map((g) => g.name).join();
  assert.doesNotMatch(groups("finasteride"), /Imine|Alcohol/);
  assert.doesNotMatch(groups("GDP"), /Imine/);
});

test("the corrections win over the package", () => {
  for (const { name, names, formula, chembl } of EXTRA) {
    for (const each of [name, ...names]) assert.equal(lookup(each).source, `ChEMBL ${chembl}`, each);
    assert.equal(formulaOf(name), formula);
  }
  for (const [name, cid] of Object.entries(POINTERS)) assert.equal(lookup(name).source, `PubChem CID ${cid}`, name);
  for (const name of LEFT_OUT) assert.equal(lookup(name), undefined);
});

test("headings read like names, and odd input finds nothing", () => {
  for (const [name, heading] of [["zinc oxide", "Zinc oxide"], ["DMF", "N,N-Dimethylformamide"], ["p-cymene", "p-Cymene"], ["tert-butanol", "tert-Butanol"], ["xylose", "Xylose"], ["copper(ii) oxide", "Cupric oxide"]]) assert.equal(lookup(name).name, heading);
  assert.equal(lookup("acetanilide").iupac, "N-phenylethanamide");
  assert.equal(lookup("glycine").iupac, "2-aminoethanoic acid"); // rewritten from PubChem's "2-azanylethanoic acid"
  assert.equal(lookup("caffeine\u200b").name, "Caffeine");
  assert.equal(lookup("L-alanine").name, "L-Alanine");
  assert.equal(lookup("caffeine").name, "Caffeine");
  assert.equal(lookup("penicillin g").name, "Penicillin G");
  for (const name of ["", " ", "\t5", "caffeine\t1", "flibbertium", "__proto__"]) assert.equal(lookup(name), undefined, name);
});
