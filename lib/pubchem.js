// Name to structure, from PubChem. Only the name leaves this server.
import { ChemError } from "./chem.js";

const URL_BY_NAME = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/property/Title,IUPACName,SMILES/JSON";
const KEEP = 500;

export function createPubChem({ fetch = globalThis.fetch, timeoutMs = 8000 } = {}) {
  const cache = new Map();
  const unavailable = (name, why) =>
    new ChemError(`PubChem could not be reached to look up "${name}" (${why}). Call again with smiles if you are sure of the structure, or try again shortly.`);

  return async function lookup(input) {
    const name = String(input).trim();
    const key = name.toLowerCase();
    if (cache.has(key)) return cache.get(key);
    let response;
    let body;
    try {
      // POST, so a name with a slash in it is still one name.
      response = await fetch(URL_BY_NAME, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({ name }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) body = await response.json();
    } catch (error) {
      throw unavailable(name, error.name === "TimeoutError" ? "it took too long" : "network error");
    }
    if (response.status === 404 || response.status === 400) {
      throw new ChemError(`PubChem has no compound named "${name}". Check the spelling, try another name for it, or call again with smiles.`);
    }
    if (!response.ok) throw unavailable(name, `HTTP ${response.status}`);
    const found = body?.PropertyTable?.Properties?.[0];
    if (!found?.SMILES) throw new ChemError(`PubChem has no structure for "${name}". Call again with smiles.`);
    const result = { smiles: found.SMILES, name: found.Title ?? name, iupac: found.IUPACName, cid: found.CID };
    if (cache.size >= KEEP) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return result;
  };
}
