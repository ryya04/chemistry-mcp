import { z } from "zod";
import { analyse, ChemError } from "./chem.js";

export const META_KEY = "chemistry-mcp/molecule";

const counted = (names) => [...new Set(names)].map((n) => (names.filter((m) => m === n).length > 1 ? `${n} x${names.filter((m) => m === n).length}` : n));

export const showMolecule = {
  name: "show_molecule",
  title: "Show molecule",
  description:
    "Draws one molecule's 2D structure in the chat, with its functional groups named, R/S and E/Z labels, formula and molar mass, and a 3D model the person can turn. " +
    "Use it whenever a structure would help, instead of writing HTML, SVG or ASCII art. " +
    "Give name (looked up in PubChem, so the structure is right) or, for something without a common name, smiles. " +
    "One molecule per call; call it again for another. The person already sees the drawing, so do not describe or redraw it.",
  inputSchema: {
    name: z.string().trim().min(1).max(300).optional().describe("Common, brand or IUPAC name in English, e.g. caffeine. Preferred."),
    smiles: z.string().trim().min(1).max(2000).optional().describe("SMILES, with stereochemistry when it matters. Used instead of a lookup."),
    title: z.string().trim().min(1).max(120).optional().describe("Heading for the drawing, e.g. the name in the person's language."),
  },
  async call({ name, smiles, title }, { lookup }) {
    if (!name && !smiles) throw new ChemError("Give a name or a smiles.");
    const found = smiles ? { smiles, name } : await lookup(name);
    const mol = analyse(found.smiles);
    const heading = title ?? found.name ?? mol.formula;
    const value = {
      shown: heading,
      ...(found.iupac && { iupac: found.iupac }),
      formula: mol.formula,
      ...(mol.charge && { charge: mol.charge }),
      molarMass: mol.mass,
      smiles: mol.smiles,
      functionalGroups: counted(mol.groups.map((g) => g.name)),
      ...(mol.stereo.length && { stereo: mol.stereo }),
      ...(mol.warnings.length && { warnings: mol.warnings }),
      ...(found.cid && { source: `PubChem CID ${found.cid}` }),
    };
    // The SMILES stays in: the page asks for the 3D shape with it.
    const { stereo: _, parts: __, ...drawing } = mol;
    return { value, meta: { ...drawing, title: heading, ...(found.iupac && { iupac: found.iupac }) } };
  },
};

// Called by the page, not the assistant, when the person asks for 3D.
export const moleculeShape = {
  name: "molecule_shape",
  title: "Molecule in 3D",
  description: "Works out a 3D shape for the molecule a show_molecule drawing shows. The drawing calls this itself when the person opens its 3D view; the assistant has no need to.",
  inputSchema: {
    smiles: z.string().trim().min(1).max(2000).describe("SMILES of the molecule, as show_molecule returned it."),
  },
  // Atoms as [element, x, y, z] in ångströms, hydrogens included; bonds as [atom, atom, order].
  call: ({ smiles }, { shape }) => shape(smiles),
};
