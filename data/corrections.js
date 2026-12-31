// What the package `chemicals` leaves out or gets wrong. Kept short on purpose:
// a pointer to a molecule it already has comes before a structure of our own.

// A name, and the PubChem CID (in the package) it should mean.
export const POINTERS = {
  // The package points these at a form without R/S, or at something else.
  glucose: 5793, "d-glucose": 5793, dextrose: 5793, "d-ribose": 5311110,
  sulfur: 66348, sulphur: 66348, "white phosphorus": 123286, phenanthroline: 1318,
  "5-hydroxytryptophan": 439280, "5-htp": 439280, coniine: 441072, homoserine: 12647, norleucine: 21236, penicillamine: 5852, dmpu: 81646,
  ephedrine: 9294, ornithine: 6262, thyroxine: 5819, anethole: 637563, "d-limonene": 440917, "l-limonene": 439250,
  // A plain amino acid name means the L form, as in textbooks and proteins.
  alanine: 5950, arginine: 6322, asparagine: 6267, "aspartic acid": 5960, "glutamic acid": 33032,
  isoleucine: 6306, leucine: 6106, methionine: 6137, phenylalanine: 6140, proline: 145742, threonine: 6288,
  // Short and everyday names it leaves out, or gives to several molecules.
  thf: 8028, dcm: 6344, "2,4-d": 1486, hydrogen: 783, gypsum: 24928, "epsom salt": 24843, "epsom salts": 24843,
  "copper oxide": 14829, "manganese sulfate": 24580, "manganese(ii) sulfate": 24580, "ammonium phosphate": 159282,
  msg: 23676143, "monosodium glutamate": 23676143,
};

// Names that would draw the wrong thing: mixtures, classes of compound, and
// names the package gives to one of several meanings.
export const LEFT_OUT = [
  "dna", "rna", "percocet", "vicodin", "alkane", "aldehyde", "amide", "fat", "oxalate", "medicine", "sugar", "pyrethrin",
  "xylene", "xylol", "toluidine", "cresol", "dichlorobenzene", "chlorophenol", "dinitrobenzene", "trichlorobenzene", "dimethylcyclohexane",
  "picoline", "methylpyridine", "lutidine", "naphthol", "methylnaphthalene", "hydroxybenzoic acid", "toluic acid", "benzenediol", "dihydroxybenzene",
  "chloroaniline", "dichlorophenol", "dichloroethane", "dichloroethylene", "pentanone", "hexanone", "chlorotoluene", "bromotoluene",
  "glycogen", "vitamin b", "speed", "amyl nitrite", "hydroperoxide", "phosphocholine", "phosphorylcholine", "lauryl betaine",
  // Structures the package has in a form no textbook draws, or wrong.
  "glucosamine", "d-glucosamine", "chitosamine", "galactosamine", "hypophosphorous acid", "phosphinic acid", "arsenous acid", "dimethylglyoxime",
  "sodium hypophosphite", "uranyl nitrate", "scyllo-inositol", "isoborneol", "isoalloxazine", "alaun [german]", "alumina fibre", "iothalamate", "diamthazole dihydrochloride",
  "3-bromo-2-methyl-propene", "humulene oxide", "2-chloro-4-fluorobenzenamine", "praseodymium phosphate", "meta nitro benzoyl chloride", "gulose", "singlet oxygen", "silver oxide", "magnetite", "edc", "2,4-dnp",
];

// Structures the package files under the wrong name. 5283710 is the 3-epimer
// of vitamin D3, titled cholecalciferol; 5871 is "cocaine hydrochloride" with
// one bridgehead inverted; 5312852 is "ricinoleic acid" as (E,12S).
// The rest have bridgehead stereo that cannot exist ((-)-borneol, benztropine
// mesylate, longifolene and others).
export const MISLABELLED = [5283710, 5871, 5312852, 10049, 61060, 61061, 8584, 9003, 6647, 71637, 71962, 73511, 10137, 3084832, 6441302, 197771, 73358, 31958, 6452089, 6452351];

// PubChem CIDs the package has as an unusual tautomer, with the usual form
// (from ChEMBL: CHEMBL42, CHEMBL451, CHEMBL715).
export const REDRAWN = {
  2818: "CN1CCN(C2=Nc3cc(Cl)ccc3Nc3ccccc32)CC1", // clozapine
  2712: "CNC1=Nc2ccc(Cl)cc2C(c2ccccc2)=[N+]([O-])C1", // chlordiazepoxide
  4585: "Cc1cc2c(s1)Nc1ccccc1N=C2N1CCN(C)CC1", // olanzapine
};

// Headings for structures whose only titles in the package are unreadable.
export const HEADINGS = { 24580: "Manganese(II) sulfate" };

// Molecules the package lacks, or has only without R/S. Copied from ChEMBL
// (CC BY-SA 3.0, https://www.ebi.ac.uk/chembl/). `replaces` is the PubChem CID
// of the package's incomplete version, whose names move to this one.
export const EXTRA = [
  { chembl: "CHEMBL1042", name: "Cholecalciferol", formula: "C27H44O", smiles: "C=C1CC[C@H](O)C/C1=C/C=C1\\CCC[C@]2(C)[C@@H]([C@H](C)CCCC(C)C)CC[C@@H]12", names: ["vitamin d3", "colecalciferol"], replaces: 2735 },
  { chembl: "CHEMBL3", name: "Nicotine", formula: "C10H14N2", smiles: "CN1CCC[C@H]1c1cccnc1", names: ["(S)-nicotine", "(-)-nicotine", "54-11-5"] },
  { chembl: "CHEMBL485", name: "Codeine", formula: "C18H21NO3", smiles: "COc1ccc2c3c1O[C@H]1[C@@H](O)C=C[C@H]4[C@@H](C2)N(C)CC[C@@]341", names: ["76-57-3"] },
  { chembl: "CHEMBL370805", name: "Cocaine", formula: "C17H21NO4", smiles: "COC(=O)[C@H]1[C@@H](OC(=O)c2ccccc2)C[C@@H]2CC[C@H]1N2C", names: ["(-)-cocaine", "50-36-2"] },
  { chembl: "CHEMBL253582", name: "Sucrose", formula: "C12H22O11", smiles: "OC[C@H]1O[C@@](CO)(O[C@H]2O[C@H](CO)[C@@H](O)[C@H](O)[C@H]2O)[C@@H](O)[C@@H]1O", names: ["table sugar", "saccharose"], replaces: 1115 },
  { chembl: "CHEMBL1534", name: "Riboflavin", formula: "C17H20N4O6", smiles: "Cc1cc2nc3c(=O)[nH]c(=O)nc-3n(C[C@H](O)[C@H](O)[C@H](O)CO)c2cc1C", names: ["vitamin b2"], replaces: 1072 },
  { chembl: "CHEMBL170", name: "Quinine", formula: "C20H24N2O2", smiles: "C=C[C@H]1CN2CC[C@H]1C[C@H]2[C@H](O)c1ccnc2ccc(OC)cc12", names: ["130-95-0"] },
  { chembl: "CHEMBL227934", name: "Strychnine", formula: "C21H22N2O2", smiles: "O=C1C[C@@H]2OCC=C3CN4CC[C@]56c7ccccc7N1[C@H]5[C@H]2[C@H]3C[C@H]46", names: ["57-24-9"] },
  { chembl: "CHEMBL190461", name: "Cannabidiol", formula: "C21H30O2", smiles: "C=C(C)[C@@H]1CCC(C)=C[C@H]1c1c(O)cc(CCCCC)cc1O", names: ["cbd", "(-)-cannabidiol", "13956-29-1"] },
  { chembl: "CHEMBL25719", name: "Geraniol", formula: "C10H18O", smiles: "CC(C)=CCC/C(C)=C/CO", names: ["106-24-1"] },
  { chembl: "CHEMBL14830", name: "Adenosine diphosphate", formula: "C10H15N5O10P2", smiles: "Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]1O", names: ["adp", "58-64-0"] },
  { chembl: "CHEMBL1232653", name: "Flavin adenine dinucleotide", formula: "C27H33N9O15P2", smiles: "Cc1cc2nc3c(=O)[nH]c(=O)nc-3n(C[C@H](O)[C@H](O)[C@H](O)COP(=O)(O)OP(=O)(O)OC[C@H]3O[C@@H](n4cnc5c(N)ncnc54)[C@H](O)[C@@H]3O)c2cc1C", names: ["fad"] },
  { chembl: "CHEMBL8", name: "Ciprofloxacin", formula: "C17H18FN3O3", smiles: "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O", names: ["cipro"] },
  { chembl: "CHEMBL809", name: "Sertraline", formula: "C17H17Cl2N", smiles: "CN[C@H]1CC[C@@H](c2ccc(Cl)c(Cl)c2)c2ccccc21", names: ["zoloft"] },
  { chembl: "CHEMBL192", name: "Sildenafil", formula: "C22H30N6O4S", smiles: "CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12", names: ["viagra"] },
  { chembl: "CHEMBL1487", name: "Atorvastatin", formula: "C33H35FN2O5", smiles: "CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O", names: ["lipitor"] },
  { chembl: "CHEMBL1064", name: "Simvastatin", formula: "C25H38O5", smiles: "CCC(C)(C)C(=O)O[C@H]1C[C@@H](C)C=C2C=C[C@H](C)[C@H](CC[C@@H]3C[C@@H](O)CC(=O)O3)[C@H]21", names: ["zocor"] },
];
