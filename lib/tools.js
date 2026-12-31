import { z } from "zod";
import { analyse, ChemError } from "./chem.js";

export const META_KEY = "chemistry-mcp/molecule";

const counted = (names) => [...new Set(names)].map((n) => (names.filter((m) => m === n).length > 1 ? `${n} x${names.filter((m) => m === n).length}` : n));

export const showMolecule = {
  name: "show_molecule",
  title: "Show molecule",
  description:
    "Draws one molecule's 2D structure in the chat, with its functional groups named, R/S and E/Z labels, formula and molar mass. " +
    "Use it whenever a structure would help, instead of writing HTML, SVG or ASCII art. " +
    "Give name: it is looked up in a built-in table of about 76,000 compounds, so the structure does not come from memory. If the name is not there, give smiles. " +
    "One molecule per call; call it again for another. The person already sees the drawing, so do not describe or redraw it.",
  inputSchema: {
    name: z.string().trim().min(1).max(300).optional().describe("Common, brand or IUPAC name in English, e.g. caffeine. Preferred."),
    smiles: z.string().trim().min(1).max(2000).optional().describe("SMILES, with stereochemistry when it matters. Used instead of a lookup, and the drawing says so."),
    title: z.string().trim().min(1).max(120).optional().describe("Heading for the drawing, e.g. the name in the person's language."),
  },
  async call({ name, smiles, title }, { lookup }) {
    if (!name && !smiles) throw new ChemError("Give a name or a smiles.");
    const found = smiles ? { smiles, name } : lookup(name);
    if (!found) throw new ChemError(`"${name}" is not in the built-in table. Check the spelling, try another name for it, or call again with smiles if you are sure of the structure.`);
    const given = found.smiles.trim();
    const mol = analyse(given);
    const heading = title ?? found.name ?? mol.formula;
    const value = {
      shown: heading,
      ...(found.iupac && { iupac: found.iupac }),
      formula: mol.formula,
      ...(mol.charge && { charge: mol.charge }),
      molarMass: mol.mass,
      smiles: given, // as it came: the redrawn one can lose its E/Z in other software
      functionalGroups: counted(mol.groups.map((g) => g.name)),
      ...(mol.stereo.length && { stereo: mol.stereo }),
      ...(mol.warnings.length && { warnings: mol.warnings }),
      source: found.source ?? "your smiles, not looked up",
    };
    const { smiles: _, stereo: __, parts: ___, ...drawing } = mol;
    return { value, meta: { ...drawing, title: heading, lookedUp: !smiles, ...(found.iupac && { iupac: found.iupac }) } };
  },
};
