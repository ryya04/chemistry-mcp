// Which of the package's names can be trusted for a structure. Its synonym
// lists are loose: "sulfur" is listed under hydrogen sulfide, "L-glucose" under
// a sugar drawn without R/S. A name left out only means the assistant writes
// the structure itself, so every doubt here ends in leaving the name out.
import { counts } from "./check-molecule.js";

export const CAS = /^\d{2,7}-\d\d-\d$/;

const ELEMENTS = "hydrogen H,helium He,lithium Li,beryllium Be,boron B,carbon C,nitrogen N,oxygen O,fluorine F,neon Ne,sodium Na,magnesium Mg,aluminium Al,aluminum Al,silicon Si,phosphorus P,sulfur S,sulphur S,brimstone S,chlorine Cl,argon Ar,potassium K,calcium Ca,scandium Sc,titanium Ti,vanadium V,chromium Cr,manganese Mn,iron Fe,cobalt Co,nickel Ni,copper Cu,zinc Zn,gallium Ga,germanium Ge,arsenic As,selenium Se,bromine Br,krypton Kr,rubidium Rb,strontium Sr,yttrium Y,zirconium Zr,niobium Nb,molybdenum Mo,technetium Tc,ruthenium Ru,rhodium Rh,palladium Pd,silver Ag,cadmium Cd,indium In,tin Sn,antimony Sb,tellurium Te,iodine I,xenon Xe,cesium Cs,caesium Cs,barium Ba,lanthanum La,cerium Ce,praseodymium Pr,neodymium Nd,samarium Sm,europium Eu,gadolinium Gd,terbium Tb,dysprosium Dy,holmium Ho,erbium Er,thulium Tm,ytterbium Yb,lutetium Lu,hafnium Hf,tantalum Ta,tungsten W,rhenium Re,osmium Os,iridium Ir,platinum Pt,gold Au,mercury Hg,quicksilver Hg,thallium Tl,lead Pb,bismuth Bi,polonium Po,radon Rn,radium Ra,thorium Th,uranium U,plutonium Pu";
const ELEMENT = new Map(ELEMENTS.split(",").map((pair) => pair.split(" ")));
const FORMS = /\b(elemental|atomic|molecular|metallic|metal|powder|colloidal|precipitated|sublimed|flowers of|pure|native|gas|solid|dust|crystalline|amorphous)\b/g;

const POLYMER = /^poly[ (-]|^poly(ethylene|propylene|styrene|vinyl|acryl|urethane|ester|amide|carbonate|butadiene|isoprene|siloxane|tetrafluoro|methyl|oxy|butylene|chloroprene|saccharide|peptide|phosph|sulf|silic|butene|isobut|lact|glycol|imide|ether|ol\b)|polymer|oligomer|\bresins?\b|\brubber\b|\blatex\b|plexiglas|bakelite|neoprene|nylon|teflon|silicone|kevlar|dacron|lucite|perspex|styrofoam|\bpvc\b|\bpeg\b|\bptfe\b/;

const HYDRATES = { mono: 1, di: 2, tri: 3, tetra: 4, penta: 5, hexa: 6, hepta: 7, octa: 8, nona: 9, deca: 10, undeca: 11, dodeca: 12 };

// Short names the package gives to one molecule that students use that way.
const SHORT = new Set("dmf thf tnt atp adp amp gtp gdp ctp utp udp nad fad dms tfa lsd thc cbd ddt bpa mek ipa dmt mtx bht bha tmb dbu dcc dma nmp msg mvk tca gbl cdi tce rdx nbs ncs dtt bme d2o coa plp sds asa ddq t3 t4 mes hmf tdi nmo iaa dde hmx nta khp vma gmp cmp ump fmn ghb inh vx gly ala val leu ile pro phe trp met ser thr cys tyr asn gln asp glu lys arg his".split(" "));
const SALT = /(hydrochloride|hcl|hydrobromide|sulfate|sodium|potassium|calcium|citrate|tartrate|maleate|fumarate|phosphate|acetate|nitrate|mesylate|chloride|bromide|iodide)$/;

// Whether a lower-case name spells this formula: "co2" for CO2, "hcl" for HCl.
const SYMBOLS = new Set([...ELEMENT.values()]);
const TAGS = new Set("INN USP BAN JAN USAN IUPAC NF VAN ACN CAS DCF DCIT NSC ISO BSI ACGIH OSHA IARC MI MART VANDF WHO HSDB I II III IV V VI VII VIII".split(" "));
function spells(name, formula, at = 0, soFar = "") {
  if (at === name.length) return soFar !== "" && counts(soFar) === formula;
  for (const length of [2, 1]) {
    const symbol = name[at]?.toUpperCase() + name.slice(at + 1, at + length);
    const digits = name.slice(at + length).match(/^\d*/)[0];
    if (symbol.length === length && SYMBOLS.has(symbol) && spells(name, formula, at + length + digits.length, soFar + symbol + digits)) return true;
  }
  return false;
}

// Stereo labels in a name: R/S and E/Z lists in brackets, D/L, (+)/(-),
// cis/trans. Lower case, as normal() leaves names.
const LIST = /(?<![a-z])[(\[]((?:\d*[a-z]?'*)?[rsez]\*?(?:,\s*(?:\d*[a-z]?'*)?[rsez]\*?)*)[)\]]/g;
// "d-2-aminobutyric acid" and "d-3,4-dichloro..." carry a label; "vitamin d-3"
// and the code "d-50" do not.
const DL = /(^|[\s,;(\[-])(dl|ld|d,l|d|l)(?=-(?!\d+($|[\s)]))|\(|\)-)/g;
// "(RS)" is a racemate; "(R,S)" without locants is that or a meso form.
const BOTH = /(?<![a-z])[(\[](\d*(rs|sr)|r,s|s,r)[)\]]/;
// Names of isotope-labelled compounds: "-d4", "deuterio", "(13C)".
const ISOTOPE = /-d\d{0,2}$|-d\d{1,2}(?![a-z0-9])|\(d\d{1,2}\)|deuter|triti|\([23]h\d+\)|(^|[-(\[ ])(1[1-4]c|15n|1[78]o|10b|3[2-5]s|3[23]p|125i|131i|18f)($|[-)\], ])/;
// A word that promises an element: "sodium", "disodium", "hydrochloride".
const PROMISES = new Map([["hydrochloride", "Cl"], ["dihydrochloride", "Cl"], ["hcl", "Cl"], ["chloride", "Cl"], ["hydrobromide", "Br"], ["bromide", "Br"], ["hydroiodide", "I"], ["iodide", "I"], ["fluoride", "F"], ["sulfate", "S"], ["sulphate", "S"], ["bisulfate", "S"], ["sulfite", "S"], ["sulfide", "S"], ["nitrate", "N"], ["nitrite", "N"], ["phosphate", "P"], ["phosphite", "P"], ["hydriodide", "I"], ["perchlorate", "Cl"], ["hydride", "H"], ["oxide", "O"],
  ["mesylate", "S"], ["methanesulfonate", "S"], ["tosylate", "S"], ["besylate", "S"], ["esylate", "S"], ["isethionate", "S"], ["ferric", "Fe"], ["ferrous", "Fe"], ["cupric", "Cu"], ["cuprous", "Cu"], ["stannous", "Sn"], ["stannic", "Sn"], ["mercuric", "Hg"], ["mercurous", "Hg"], ["plumbous", "Pb"], ["argentic", "Ag"], ["auric", "Au"]]);
const SIGN = /\((\+|-|\+\/-|\+-|±)\)/g;
const CISTRANS = /(?<![a-z])(cis|trans)(?![a-z])/g;

export function labels(name) {
  const found = { r: 0, s: 0, e: 0, z: 0, relative: false, hand: false, racemic: false, cis: 0, trans: 0 };
  for (const [, list] of name.matchAll(LIST)) {
    for (const token of list.split(",")) {
      if (token.includes("*")) found.relative = true;
      if (/(rs|sr)\*?$/.test(token.trim())) found.unclear = found.racemic = true;
      found[token.replace(/[*\s]/g, "").at(-1)]++;
    }
  }
  if (BOTH.test(name)) found.unclear = found.racemic = true;
  for (const [, , which] of name.matchAll(DL)) which.length > 1 ? (found.racemic = true) : (found.hand = true);
  for (const [, sign] of name.matchAll(SIGN)) sign.length > 1 || sign === "±" ? (found.racemic = true) : (found.hand = true);
  if (/(?<![a-z])(rac|racemic)(?![a-z])/.test(name)) found.racemic = true;
  if (/^(levo|dextro)(?=[a-z])/.test(name)) found.hand = true;
  for (const [, which] of name.matchAll(CISTRANS)) found[which]++;
  found.any = found.r + found.s + found.e + found.z + found.cis + found.trans > 0 || found.hand || found.racemic;
  return found;
}

// The same name for the mirror image or the other double-bond form.
export const opposite = (name) =>
  name
    .replace(LIST, (all) => all.replace(/[rsez](?=\*?[,)\]])/g, (c) => ({ r: "s", s: "r", e: "z", z: "e" })[c]))
    .replace(DL, (all, lead, which) => lead + ({ d: "l", l: "d" }[which] ?? which))
    .replace(SIGN, (all, sign) => (sign === "+" ? "(-)" : sign === "-" ? "(+)" : all))
    .replace(CISTRANS, (all, which) => (which === "cis" ? "trans" : "cis"));

// Why this name cannot stand for this structure, or "" when it can.
// name: as normal() gives it. raw: as the package wrote it. info: from check().
export function refuses(name, raw, row, info, all) {
  if (CAS.test(name)) return row.cas.has(name) ? "" : "CAS number of something else";
  if (POLYMER.test(name)) return "polymer";
  const title = row.titles.has(name);
  // ("nitrogen-15" is the element too, not the ammonia the package files it under.)
  const element = ELEMENT.get(name.replace(FORMS, "").replace(/-\d+$/, "").replace(/\s+/g, " ").trim());
  if (name.length <= 3 && !title && !element && !SHORT.has(name) && !(/^[a-z0-9]+$/.test(name) && spells(name, counts(row.formula)))) return "short";

  if (element && counts(row.formula).replace(/,\d+/g, "") !== element) return "element";
  const written = raw.match(/\(((?:[A-Z][a-z]?\d*){2,})\)$/)?.[1];
  if (written && !TAGS.has(written) && counts(written) !== counts(row.formula)) return "formula in the name";

  // Each element a word promises must be there: "morphine sulfate" has S,
  // "lithium bicarbonate" has Li.
  const has = new Set(counts(row.formula).replace(/,\d+/g, "").split(","));
  for (const word of name.split(/[^a-z]+/)) {
    const bare = word.replace(/^(mono|di|tri|tetra|penta|hexa|hemi|sesqui|bis|tris)(?=[a-z]{4})/, "");
    const promised = PROMISES.get(word) ?? PROMISES.get(bare) ?? ELEMENT.get(bare);
    if (promised && !has.has(promised)) return "names an element the structure lacks";
  }
  // "metoprolol succinate" and "estriol propionate" on metoprolol and estriol:
  // a salt or ester of what the structure is.
  const parent = name.match(/^(.+) \S+(ate|ide|ite)$/)?.[1];
  if (!title && parent && all.has(parent)) return "salt or ester of what the structure is";
  if (!title && /(^| )(hemi|sesqui)?hydrate$/.test(name) && !info.waters) return "hydrate count";
  if (!title && ISOTOPE.test(name) && !/\[\d+[A-Z]/.test(row.smiles)) return "isotope name, structure without isotopes";

  const label = labels(name);
  const centres = info.R + info.S;
  if (label.any) {
    // Where the labels can be counted against the structure, that settles it.
    // (Equal counts settle it only when all labels are one letter: "(1R,2S)"
    // and "(1S,2R)" count the same.)
    const rs = !label.relative && !label.unclear && label.r + label.s > 0 && label.r + label.s === centres && !info.openAtoms;
    const ez = label.e + label.z > 0 && label.e + label.z === info.E + info.Z && !info.openBonds;
    const settled = (rs && !(label.r && label.s)) || (ez && !(label.e && label.z));
    const side = label.cis + label.trans === 1 && info.E + info.Z === 1 && !centres && !(label.e + label.z);
    if (rs && label.r !== info.R) return "R/S differs";
    if (ez && label.e !== info.E) return "E/Z differs";
    if (side && (label.cis ? info.E : info.Z)) return "cis/trans differs";
    if (label.unclear && centres && !title) return "racemic name, one-handed structure";
    if (!settled && !side && !title && all.has(opposite(name)) && opposite(name) !== name) return "opposite name on the same structure";
    // "d-treitol" under the title "L-threitol".
    const hand = (text) => {
      const found = new Set([...text.matchAll(DL)].map((m) => m[2]).filter((which) => which.length === 1));
      return found.size === 1 ? [...found][0] : undefined;
    };
    if (!title && hand(name) && [...row.titles].some((t) => hand(t) && hand(t) !== hand(name))) return "D/L opposite to the title";
    if ((label.hand || label.r + label.s > 0) && !centres) return "handed name, structure without R/S";
    if (label.racemic && centres) return "racemic name, one-handed structure";
    if (label.e + label.z > 0 && !(info.E + info.Z)) return "E/Z name, structure without E/Z";
    // (Ring cis/trans often sits on centres that carry no R/S: count the marks.)
    if (label.cis + label.trans > 0 && !(info.E + info.Z) && centres < 2 && (row.smiles.match(/@+/g) ?? []).length < 2) return "cis/trans name, structure without it";
  }

  // "bupropion" on a structure titled "bupropion hydrochloride".
  if (!title && [...row.titles].some((t) => t.startsWith(`${name} `) && SALT.test(t))) return "name without its salt";

  const hydrate = name.match(/(mono|di|tri|tetra|penta|hexa|hepta|octa|nona|undeca|dodeca|deca)hydrate/);
  if (hydrate && HYDRATES[hydrate[1]] !== info.waters) return "hydrate count";
  if (/\banhydrous\b/.test(name) && info.waters) return "hydrate count";

  if (info.parts === 1) {
    if (/\bacid$/.test(name) && info.charge < 0) return "acid name on an ion";
    if (/(\b(an|cat)?ion|\(\d[-+]\))$/.test(name) && !info.charge) return "ion name on a neutral molecule";
    // "tartrate" on a structure whose title is an acid.
    const stem = !info.charge && name.match(/^(\S+?)(ate|ite)$/);
    if (stem && (all.has(`${stem[1]}${stem[2] === "ate" ? "ic" : "ous"} acid`) || (!title && [...row.titles].some((t) => /\bacid$/.test(t))))) return "ion name on the acid";
  }
  return "";
}

// PubChem's own style of systematic name, as most textbooks write it.
const COUNT = { bis: "di", tris: "tri", tetrakis: "tetra", pentakis: "penta", hexakis: "hexa", heptakis: "hepta", octakis: "octa" };
const GROUP = { oxidanyl: "hydroxy", azanyl: "amino", chloranyl: "chloro", bromanyl: "bromo", fluoranyl: "fluoro", iodanyl: "iodo" };
const NORMAL = "(?!-(?:but|prop|pent|hex|hept|oct|non|dec|undec|dodec|tridec|tetradec|pentadec|hexadec|heptadec|octadec|nonadec|eicos|icos|docos|amyl|alk|paraffin|valer|capro|capryl))";

// Capitals for a name the package wrote in lower case: R, S, E, Z, D, L, the
// locant N and ring H. "n-butanol" keeps its n: that one means normal.
const capitals = (name) =>
  name
    .replace(LIST, (all) => all.replace(/[rsez](?=\*?[,)\]])/g, (c) => c.toUpperCase()))
    .replace(DL, (all, lead, which) => lead + which.toUpperCase())
    .replace(new RegExp(`(^|[-,(\\[ ])n('*)(?=,|-)${NORMAL}`, "g"), "$1N$2")
    .replace(/(\d[a-z]?)h(?=[-,)\]])/g, "$1H")
    .replace(/\$l\^\{(\d)\}\$?/g, "λ$1")

    .replace(/\((i{1,3}|iv|vi{0,3}|ix|x)\)/g, (all) => all.toUpperCase());

export const systematic = (name) => {
  // (dioxidanyl is hydroperoxy and diazanyl is hydrazinyl: not worth guessing.)
  if (!name || /;|\$l|(di|tri)(oxid|az)anyl/.test(name)) return "";
  const text = name
    .replace(/\b(bis|tris|tetrakis|pentakis|hexakis|heptakis|octakis)\((oxidanyl|azanyl|chloranyl|bromanyl|fluoranyl|iodanyl)\)/g, (all, n, group) => COUNT[n] + GROUP[group])
    .replace(/oxidanylidene/g, "oxo").replace(/azanylidene/g, "imino")
    .replace(/oxidanyl|azanyl|chloranyl|bromanyl|fluoranyl|iodanyl/g, (group) => GROUP[group]);
  return /[a-z]anyl(?!idene)|[^f]anylidene/.test(text.replace(/sulfanyl|selanyl|phosphanyl|silanyl|stannanyl|germanyl|boranyl/g, "")) ? "" : capitals(text);
};

// A name as a heading: "l-alanine" to "L-Alanine", "p-cymene" to "p-Cymene",
// "penicillin g" to "Penicillin G".
const PREFIX = new Set("cis trans sec tert sym unsym syn anti endo exo alpha beta gamma delta epsilon omega meso rac ortho meta para erythro threo ent".split(" "));
export const heading = (name) => {
  let text = name === name.toLowerCase() ? capitals(name).replace(/ [a-z]$/, (all) => all.toUpperCase()) : name.replace(DL, (all, lead, which) => lead + which.toUpperCase());
  for (const word of text.matchAll(/(?<![A-Za-z'\d])[A-Za-z]{2,}/g)) {
    if (PREFIX.has(word[0]) || /^(DL|LD)$/.test(word[0])) continue;
    if (/[a-z]/.test(word[0][0])) text = text.slice(0, word.index) + word[0][0].toUpperCase() + text.slice(word.index + 1);
    break;
  }
  return text;
};
