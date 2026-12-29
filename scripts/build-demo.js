#!/usr/bin/env node
// Writes demo/index.html: the viewer with sample molecules, for looking at it
// in a browser. Structures are given as SMILES here, not looked up.
import { writeFileSync } from "node:fs";
import { analyse } from "../lib/chem.js";
import { shapeOf } from "../lib/shape.js";
import { buildPage } from "./build-ui.js";

const SAMPLES = {
  Caffeine: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
  Aspirin: "CC(=O)Oc1ccccc1C(=O)O",
  "L-Alanine": "C[C@H](N)C(=O)O",
  Cholesterol: "C[C@H](CCCC(C)C)[C@H]1CC[C@@H]2[C@@]1(CC[C@H]3[C@H]2CC=C4[C@@]3(CC[C@@H](C4)O)C)C",
  "Penicillin G": "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O",
  Morphine: "CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O",
  Retinal: "CC1=C(C(CCC1)(C)C)/C=C/C(=C/C=C/C(=C/C=O)/C)/C",
  ATP: "c1nc(c2c(n1)n(cn2)[C@H]3[C@@H]([C@@H]([C@H](O3)COP(=O)(O)OP(=O)(O)OP(=O)(O)O)O)O)N",
  TNT: "Cc1c(cc(cc1[N+](=O)[O-])[N+](=O)[O-])[N+](=O)[O-]",
};
const data = Object.entries(SAMPLES).map(([title, smiles]) => ({ ...analyse(smiles), shape: shapeOf(smiles), title }));
const css = `:root{--page:light-dark(#fff,#1f1e1d)}:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
html{background:var(--page)}#app{max-width:760px;margin:0 auto;padding:16px 16px 24px}
#pick{display:flex;gap:4px;overflow-x:auto;max-width:760px;margin:0 auto;padding:12px 16px 4px}
#pick button{flex:none;min-height:44px;padding:0 14px;border:0;border-radius:8px;background:none;color:var(--ink-2);font:inherit;cursor:pointer}
#pick button[aria-pressed=true]{background:var(--wash);color:var(--ink)}#pick button:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}`;
const html = (await buildPage("ui/demo/main.js"))
  .replace("<title>Molecule</title>", '<title>Chemistry MCP prototype</title>\n<meta name="claude:search" content="A viewer for chemical structures in 2D and 3D. Pick one of nine sample molecules to see its skeletal formula with functional groups tinted and named, R/S and E/Z labels, formula and molar mass. Toggles show lone pairs, C and H labels and atom numbers. A 3D button shows the same molecule as a ball-and-stick, stick or space-filling model that turns when dragged.">')
  .replace("</style>", () => `${css}</style>`)
  .replace("<main id", '<nav id="pick" aria-label="Molecule"></nav>\n<main id')
  .replace("<script>", () => `<script>const MOLECULES=${JSON.stringify(data).replace(/</g, "\\u003c")};</script>\n<script>`);
writeFileSync(new URL("../demo/index.html", import.meta.url), html);
console.log(`demo/index.html  ${(html.length / 1024).toFixed(1)} kB`);
