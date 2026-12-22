// Names the functional groups in a molecule, for someone learning to spot
// them. Each heteroatom is claimed by one group, the most specific first, so
// the O of an ester is not also called an ether.
//
// `g` is the plain graph built in chem.js:
//   atoms: [{ e, q, h, arom }]   nbr: [[{ to, o, arom, bond }]]
//   rings: [{ atoms, arom }]

const HALOGENS = new Set(["F", "Cl", "Br", "I"]);

const AROMATIC_RINGS = {
  "6:": "Benzene ring",
  "6:N0": "Pyridine ring",
  "6:N0,N1": "Pyridazine ring",
  "6:N0,N2": "Pyrimidine ring",
  "6:N0,N3": "Pyrazine ring",
  "5:N0": "Pyrrole ring",
  "5:O0": "Furan ring",
  "5:S0": "Thiophene ring",
  "5:N0,N1": "Pyrazole ring",
  "5:N0,N2": "Imidazole ring",
  "5:N0,N1,N2": "Triazole ring",
  "5:N0,N1,N3": "Triazole ring",
  "5:N0,N1,N2,N3": "Tetrazole ring",
  "5:N0,O1": "Isoxazole ring",
  "5:N0,S1": "Isothiazole ring",
  "5:N0,O2": "Oxazole ring",
  "5:N0,S2": "Thiazole ring",
};

// The smallest description of where the heteroatoms sit, whichever atom and
// direction the ring is read from.
function ringKey(ring, atoms) {
  const n = ring.length;
  let best;
  for (let start = 0; start < n; start++) {
    for (const step of [1, -1]) {
      const spots = [];
      for (let i = 0; i < n; i++) {
        const e = atoms[ring[(start + step * i + n * n) % n]].e;
        if (e !== "C") spots.push(e + i);
      }
      const at = spots.map((s) => s.replace(/\D/g, "").padStart(2, "0")).join() + spots.join();
      if (!best || at < best.at) best = { at, spots };
    }
  }
  return `${n}:${best.spots.sort().join()}`;
}

export function findGroups(g) {
  const { atoms, nbr, rings } = g;
  const groups = [];
  const used = new Set();
  const add = (name, members, kind = "group") => {
    groups.push({ name, atoms: [...new Set(members)], kind });
    for (const i of members) if (atoms[i].e !== "C") used.add(i);
  };
  const el = (i) => atoms[i].e;
  const by = (i, e, o) => nbr[i].filter((n) => (e === undefined || el(n.to) === e) && (o === undefined || n.o === o)).map((n) => n.to);
  const degree = (i) => nbr[i].length;
  const free = (i) => !used.has(i);
  const sharedRing = (a, b) => rings.find((r) => r.atoms.includes(a) && r.atoms.includes(b));
  const isCarbonyl = (i) => el(i) === "C" && by(i, "O", 2).length === 1;
  const each = (e, fn) => atoms.forEach((a, i) => a.e === e && fn(i, a));

  // Phosphorus and sulfur centres
  each("P", (p) => {
    const o = by(p, "O");
    if (o.length >= 3 && by(p, "O", 2).length) add(by(p, "C").length ? "Phosphonate" : "Phosphate", [p, ...o]);
  });
  each("S", (s) => {
    const oxo = by(s, "O", 2);
    const single = by(s, "O", 1);
    const n = by(s, "N", 1);
    if (oxo.length === 2) {
      if (n.length) add("Sulfonamide", [s, ...oxo, ...n]);
      else if (single.length === 2) add(single.every((i) => atoms[i].h) ? "Sulfuric acid" : "Sulfate", [s, ...oxo, ...single]);
      else if (single.length === 1) {
        const o = single[0];
        add(atoms[o].h ? "Sulfonic acid" : atoms[o].q < 0 ? "Sulfonate" : "Sulfonate ester", [s, ...oxo, o]);
      } else add("Sulfone", [s, ...oxo]);
    } else if (oxo.length === 1 && by(s, "C").length === 2) add("Sulfoxide", [s, ...oxo]);
  });

  // Nitrogen with nitrogen or oxygen
  each("N", (n) => {
    if (!free(n)) return;
    const o = by(n, "O");
    if (o.length >= 2 && by(n, "O", 2).length) return add(by(n, "O").some((x) => degree(x) === 2) ? "Nitrate ester" : "Nitro", [n, ...o]);
    const nn = by(n, "N", 2);
    if (nn.length === 2) return add("Azide", [n, ...nn]);
  });
  each("N", (n) => {
    if (!free(n)) return;
    const azo = nbr[n].find((x) => el(x.to) === "N" && x.o === 2 && !x.arom && free(x.to));
    if (azo) add("Azo", [n, azo.to]);
    const c = by(n, "C", 3);
    if (c.length) add(atoms[n].q > 0 ? "Isonitrile" : "Nitrile", [n, ...c]);
  });

  // Anhydrides and imides join two carbonyls, so they go before the rest
  const spoken = new Set();
  each("O", (o) => {
    const acyl = by(o, "C", 1).filter(isCarbonyl);
    if (acyl.length === 2) {
      add("Acid anhydride", [o, ...acyl, ...acyl.flatMap((c) => by(c, "O", 2))]);
      acyl.forEach((c) => spoken.add(c));
    }
  });
  each("N", (n) => {
    if (!free(n)) return;
    const acyl = by(n, "C", 1).filter((c) => isCarbonyl(c) && by(c, "N").length === 1 && !by(c, "O", 1).length);
    if (acyl.length === 2) {
      add("Imide", [n, ...acyl, ...acyl.flatMap((c) => by(c, "O", 2))]);
      acyl.forEach((c) => spoken.add(c));
    }
  });

  // One name for each carbonyl
  each("C", (c, atom) => {
    if (!isCarbonyl(c) || spoken.has(c)) return;
    const [oxo] = by(c, "O", 2);
    const o = by(c, "O", 1);
    const n = by(c, "N", 1);
    const s = by(c, "S", 1);
    const x = nbr[c].filter((b) => HALOGENS.has(el(b.to))).map((b) => b.to);
    const all = [c, oxo, ...o, ...n, ...s, ...x];
    if (x.length) return add("Acyl halide", all);
    if (o.length === 2) return add(o.some((i) => atoms[i].h) ? "Carbonic acid" : "Carbonate", all);
    if (o.length && n.length) return add("Carbamate", all);
    if (n.length === 2) return add("Urea", all);
    if (o.length) {
      if (atoms[o[0]].h) return add("Carboxylic acid", all);
      if (atoms[o[0]].q < 0) return add("Carboxylate", all);
      return add(sharedRing(c, o[0]) ? "Lactone" : "Ester", all);
    }
    if (n.length) {
      const ring = sharedRing(c, n[0]);
      // Rings like caffeine's or uracil's are taught as amides, not lactams.
      const unsaturated = ring?.atoms.some((i) => nbr[i].some((b) => b.o === 2 && ring.atoms.includes(b.to)));
      if (!ring || ring.arom || unsaturated) return add("Amide", all);
      return add(ring.atoms.length === 4 ? "β-Lactam" : "Lactam", all);
    }
    if (s.length) return add("Thioester", all);
    if (nbr[c].some((b) => b.o === 2 && b.to !== oxo)) return; // CO2, ketenes
    if (atom.h) return add("Aldehyde", all);
    add("Ketone", all);
  });

  // Carbon-nitrogen double bonds outside aromatic rings
  each("C", (c) => {
    const imine = nbr[c].find((b) => el(b.to) === "N" && b.o === 2 && !b.arom);
    if (!imine || !free(imine.to)) return;
    const n = by(c, "N", 1).filter(free);
    if (n.length >= 2) return add("Guanidine", [c, imine.to, ...n]);
    if (n.length === 1) return add("Amidine", [c, imine.to, ...n]);
    const oh = by(imine.to, "O", 1);
    if (oh.length) return add("Oxime", [c, imine.to, ...oh]);
    add("Imine", [c, imine.to]);
  });

  // Two single-bonded O on one carbon
  each("C", (c) => {
    if (atoms[c].arom) return;
    const o = by(c, "O", 1).filter(free);
    if (o.length !== 2 || by(c, "O", 2).length) return;
    const hydroxyl = o.filter((i) => atoms[i].h).length;
    add(["Acetal", "Hemiacetal", "Hydrate"][hydroxyl], [c, ...o]);
  });

  each("O", (o, atom) => {
    if (!free(o) || atom.arom) return;
    const c = by(o, "C", 1);
    const peroxide = by(o, "O", 1).filter(free);
    if (peroxide.length) return add("Peroxide", [o, ...peroxide]);
    if (atom.h === 1 && c.length === 1) {
      if (atoms[c[0]].arom) return add("Phenol", [o]);
      if (nbr[c[0]].some((b) => b.o === 2 && el(b.to) === "C")) return add("Enol", [o, c[0]]);
      return add("Alcohol", [o]);
    }
    if (c.length === 2) {
      const ring = sharedRing(c[0], c[1]);
      if (ring?.atoms.length === 3 && ring.atoms.includes(o)) return add("Epoxide", [o, ...c]);
      return add("Ether", [o]);
    }
    if (atom.q < 0 && c.length === 1) add("Alkoxide", [o]);
  });

  each("N", (n, atom) => {
    if (!free(n) || atom.arom) return;
    const c = by(n, "C", 1);
    if (!c.length || c.length !== degree(n)) return;
    if (atom.q > 0) return add("Ammonium", [n]);
    if (c.length + atom.h !== 3) return;
    add(["Primary amine", "Secondary amine", "Tertiary amine"][c.length - 1], [n]);
  });

  each("S", (s, atom) => {
    if (!free(s) || atom.arom) return;
    const other = by(s, "S", 1).filter(free);
    if (other.length) return add("Disulfide", [s, ...other]);
    const c = by(s, "C", 1);
    if (atom.h && c.length === 1) return add("Thiol", [s]);
    if (c.length === 2) add("Thioether", [s]);
  });

  atoms.forEach((a, x) => {
    if (!HALOGENS.has(a.e) || !free(x) || degree(x) !== 1) return;
    const c = nbr[x][0].to;
    if (el(c) !== "C") return;
    const onC = nbr[c].map((b) => b.to).filter((i) => HALOGENS.has(el(i)));
    if (onC.length === 3 && onC.every((i) => el(i) === "F")) return add("Trifluoromethyl", [c, ...onC]);
    add(atoms[c].arom ? "Aryl halide" : "Alkyl halide", [x]);
  });

  // Carbon-carbon multiple bonds
  const seen = new Set();
  each("C", (c) => {
    for (const b of nbr[c]) {
      if (b.to < c || el(b.to) !== "C" || b.arom || b.o < 2 || seen.has(b.bond)) continue;
      seen.add(b.bond);
      if (groups.some((x) => x.name === "Enol" && x.atoms.includes(c) | x.atoms.includes(b.to))) continue;
      add(b.o === 3 ? "Alkyne" : "Alkene", [c, b.to]);
    }
  });

  for (const ring of rings) {
    if (!ring.arom) continue;
    const name = AROMATIC_RINGS[ringKey(ring.atoms, atoms)];
    // A ring whose carbonyls already have names (caffeine's larger one) is
    // not called aromatic on top of that.
    if (!name || ring.atoms.some((i) => by(i, "O", 2).length)) continue;
    add(name, ring.atoms, "ring");
  }
  return groups;
}
