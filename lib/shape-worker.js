// Runs shapeOf off the main thread, so a slow molecule can be given up on.
import { parentPort } from "node:worker_threads";
import { ChemError } from "./chem.js";
import { shapeOf } from "./shape.js";

parentPort.on("message", ({ id, smiles }) => {
  try {
    parentPort.postMessage({ id, shape: shapeOf(smiles) });
  } catch (error) {
    parentPort.postMessage({ id, error: String(error?.message ?? error), fixable: error instanceof ChemError });
  }
});
