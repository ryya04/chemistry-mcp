import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../scripts/check-molecule.js";
import { heading, refuses, systematic } from "../scripts/name-rules.js";

// What the rules say about one name on one structure, as build-names.js asks.
function verdict(name, smiles, formula, { titles = [], others = [], cas = [] } = {}) {
  const info = check(smiles, formula);
  assert.equal(info.why, undefined, smiles);
  const row = { smiles, formula, titles: new Set(titles), cas: new Set(cas) };
  return refuses(name, name, row, info, new Set([name, ...titles, ...others]));
}

test("each rule leaves out a name that does not fit, and keeps one that does", () => {
  const ALANINE = ["C[C@H](N)C(=O)O", "C3H7NO2"]; // L, which is S
  for (const [why, name, smiles, formula, more] of [
    ["polymer", "polyethylene", "C=C", "C2H4"],
    ["short", "la", "O[Al](O)O", "AlH3O3"],
    ["element", "sulfur", "S", "H2S"],
    ["formula in the name", "lead oxide (Pb2O3)", "O=[Pb]", "OPb"],
    ["names an element the structure lacks", "morphine sulfate", "CCO", "C2H6O"],
    ["names an element the structure lacks", "disodium edta", "CCO", "C2H6O"],
    ["names an element the structure lacks", "oxycodone hcl", "CCO", "C2H6O"],
    ["names an element the structure lacks", "lidocaine monohydrochloride", "CCO", "C2H6O"],
    ["names an element the structure lacks", "benztropine mesylate", "CCO", "C2H6O"],
    ["names an element the structure lacks", "aluminium(iii) hydride", "[Al]", "Al"],
    ["salt or ester of what the structure is", "metoprolol succinate", "CCO", "C2H6O", { others: ["metoprolol"] }],
    ["hydrate count", "guanosine hydrate", "CCO", "C2H6O"],
    ["element", "nitrogen-15", "[15NH3]", "H3N"],
    ["handed name, structure without R/S", "l-3,4-dihydroxyphenylalanine", "NC(Cc1ccc(O)c(O)c1)C(=O)O", "C9H11NO4"],
    ["handed name, structure without R/S", "dextrorphan", "CC(N)C(=O)O", "C3H7NO2"],
    ["D/L opposite to the title", "boc-d-alanin", ...ALANINE, { titles: ["boc-l-alanine"] }],
    ["R/S differs", "alanine, (ar)-", ...ALANINE],
    ["racemic name, one-handed structure", "(2rs)-alanine", ...ALANINE],
    ["ion name on the acid", "aminoacetate", "NCC(=O)O", "C2H5NO2", { titles: ["glycine"], others: ["aminoacetic acid"] }],
    ["ion name on a neutral molecule", "acetate(1-)", "CC(=O)O", "C2H4O2"],
    ["isotope name, structure without isotopes", "acetaldehyde-d4", "CC=O", "C2H4O"],
    ["R/S differs", "(2r)-2-aminopropanoic acid", ...ALANINE],
    ["handed name, structure without R/S", "l-alanine", "CC(N)C(=O)O", "C3H7NO2"],
    ["handed name, structure without R/S", "l-2-aminopropanoic acid", "CC(N)C(=O)O", "C3H7NO2"],
    ["opposite name on the same structure", "d-alanine", ...ALANINE, { others: ["l-alanine"] }],
    ["opposite name on the same structure", "(1r,2s)-ephedrine", "CN[C@@H](C)[C@H](O)c1ccccc1", "C10H15NO", { others: ["(1s,2r)-ephedrine"] }],
    ["D/L opposite to the title", "d-alanin", ...ALANINE, { titles: ["l-alanine"] }],
    ["racemic name, one-handed structure", "dl-alanine", ...ALANINE],
    ["racemic name, one-handed structure", "(rs)-alanine", ...ALANINE],
    ["E/Z differs", "(e)-but-2-ene", "C/C=C\\C", "C4H8"],
    ["E/Z name, structure without E/Z", "(e)-but-2-ene", "CC=CC", "C4H8"],
    ["cis/trans differs", "trans-2-butene", "C/C=C\\C", "C4H8"],
    ["cis/trans name, structure without it", "cis-2-butene", "CC=CC", "C4H8"],
    ["hydrate count", "magnesium chloride hexahydrate", "O.[Cl-].[Cl-].[Mg+2]", "Cl2H2MgO"],
    ["name without its salt", "bupropion", "CC(NC(C)(C)C)C(=O)c1cccc(Cl)c1.Cl", "C13H19Cl2NO", { titles: ["bupropion hydrochloride"] }],
    ["acid name on an ion", "acetic acid", "CC(=O)[O-]", "C2H3O2-"],
    ["ion name on a neutral molecule", "acetate ion", "CC(=O)O", "C2H4O2"],
    ["ion name on the acid", "tartrate", "OC(C(O)C(=O)O)C(=O)O", "C4H6O6", { titles: ["tartaric acid"] }],
    ["CAS number of something else", "624-49-7", "COC(=O)/C=C\\C(=O)OC", "C6H8O4", { cas: ["624-48-6"] }],
  ]) assert.equal(verdict(name, smiles, formula, more), why, name);

  for (const [name, smiles, formula, more] of [
    ["l-alanine", ...ALANINE],
    ["(2s)-2-aminopropanoic acid", ...ALANINE],
    ["cis-2-butene", "C/C=C\\C", "C4H8"],
    ["trans-decalin", "C1CC[C@H]2CCCC[C@@H]2C1", "C10H18"],
    ["tin", "[Sn]", "Sn"],
    ["co2", "O=C=O", "CO2"],
    ["dmf", "CN(C)C=O", "C3H7NO"],
    ["vitamin d-3", "CCO", "C2H6O"],
    ["methotrexate", "CCO", "C2H6O", { titles: ["methotrexate"] }],
    ["sodium chloride", "[Na+].[Cl-]", "ClNa"],
    ["ethylene oxide", "C1CO1", "C2H4O"],
    ["sodium hydride", "[H-].[Na+]", "HNa"],
    ["chloral hydrate", "OC(O)C(Cl)(Cl)Cl", "C2H3Cl3O2", { titles: ["chloral hydrate"], others: ["chloral"] }],
    ["(+)-alanine", ...ALANINE],
    ["624-48-6", "COC(=O)/C=C\\C(=O)OC", "C6H8O4", { cas: ["624-48-6"] }],
  ]) assert.equal(verdict(name, smiles, formula, more), "", name);
});

test("structures the package has wrong are left out", () => {
  for (const [why, smiles, formula] of [
    [/formula differs/, "CCO", "C2H6"],
    [/charges do not balance/, "[O-]S(=O)(=O)[O-].[Na+]", "NaO4S-"],
    [/loose atoms/, "[Fe].[O]", "FeO"],
    [/metal beside/, "OS(=O)(=O)O.[Mn]", "H2MnO4S"],
    [/missing bonds/, "CCCC[Sn](CCCC)CCCC", "C12H27Sn"],
    [/missing bonds/, "[N]N=[N-]", "N3-"],
    [/missing bonds/, "CC[As]", "C2H5As"],
    [/missing bonds/, "NC(=N)[Se]", "CH3N2Se"],
    [/missing bonds/, "CC(C)C[Al]CC(C)C", "C8H18Al"],
  ]) assert.match(check(smiles, formula).why, why, smiles);
  for (const [smiles, formula] of [["[C-]#[O+].[C-]#[O+].[C-]#[O+].[C-]#[O+].[C-]#[O+].[Fe]", "C5FeO5"], ["[N]=O", "NO"], ["[Al]", "Al"], ["[O-]S(=O)(=O)[O-].[Na+].[Na+]", "Na2O4S"]]) assert.equal(check(smiles, formula).why, undefined, smiles);
});

test("headings and systematic names get their capitals", () => {
  for (const [name, shown] of [
    ["l-alanine", "L-Alanine"], ["p-cymene", "p-Cymene"], ["penicillin g", "Penicillin G"], ["n,n-dimethylformamide", "N,N-Dimethylformamide"],
    ["n-butanol", "n-Butanol"], ["n-methylaniline", "N-Methylaniline"], ["tert-butanol", "tert-Butanol"], ["1h-pyrrole", "1H-Pyrrole"],
    ["(4ar,8ar)-decahydroquinoline", "(4aR,8aR)-Decahydroquinoline"], ["dl-serine", "DL-Serine"], ["benzo(e)pyrene", "Benzo(e)pyrene"],
    ["Zinc oxide", "Zinc oxide"], ["iron(ii) oxide", "Iron(II) oxide"], ["β-D-Allopyranose", "β-D-Allopyranose"],
    ["methyl 2-(triphenyl-$l^{5}-phosphanylidene)ethanoate", "Methyl 2-(triphenyl-λ5-phosphanylidene)ethanoate"],
  ]) assert.equal(heading(name), shown);
  assert.equal(systematic("2,3,4,5,6-pentakis(oxidanyl)hexanal"), "2,3,4,5,6-pentahydroxyhexanal");
  assert.equal(systematic("n-phenylethanamide"), "N-phenylethanamide");
  for (const name of ["sodium;chloride", "2-dioxidanyl-2-methyl-propane", "4-diazanylbenzenesulfonic acid", "1,3,2$l^{2}-benzodioxabismin-4-one"]) assert.equal(systematic(name), "", name);
});
