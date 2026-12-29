// 3D shapes on request. Working one out takes from a few milliseconds to many
// seconds and cannot be interrupted, so it runs in a worker that is stopped
// when it takes too long.
import { Worker } from "node:worker_threads";
import { ChemError } from "./chem.js";
import { shapeOf } from "./shape.js";

const KEEP = 200;

export function createShaper({ timeoutMs = 20000, worker: start = () => new Worker(new URL("./shape-worker.js", import.meta.url)) } = {}) {
  const cache = new Map();
  const waiting = new Map();
  let worker;
  let answered = false;
  let inline = false; // no worker can be started here: work on this thread
  let nextId = 1;

  const settle = (id, error, shape) => {
    const job = waiting.get(id);
    if (!job) return;
    waiting.delete(id);
    clearTimeout(job.timer);
    if (!waiting.size) worker?.unref();
    if (error) job.reject(error);
    else job.resolve(shape);
  };
  const stop = (why) => {
    const gone = worker;
    worker = undefined;
    gone?.removeAllListeners();
    gone?.terminate();
    for (const id of [...waiting.keys()]) settle(id, why());
  };
  const open = () => {
    if (worker) return worker;
    worker = start();
    worker.on("message", ({ id, shape, error, fixable }) => {
      answered = true;
      settle(id, error === undefined ? undefined : fixable ? new ChemError(error) : new Error(error), shape);
    });
    worker.on("error", (error) => {
      if (answered) return stop(() => error);
      // It never ran, so the jobs it was given are done here.
      inline = true;
      const jobs = [...waiting.values()];
      waiting.clear();
      stop();
      for (const job of jobs) {
        clearTimeout(job.timer);
        job.again();
      }
    });
    return worker;
  };

  const work = (smiles) =>
    new Promise((resolve, reject) => {
      if (inline) return resolve(shapeOf(smiles));
      const id = nextId++;
      const timer = setTimeout(() => stop(() => new ChemError("The 3D shape took too long to work out. This molecule is too large or too flexible for the 3D view.")), timeoutMs);
      waiting.set(id, { resolve, reject, timer, again: () => work(smiles).then(resolve, reject) });
      try {
        const w = open();
        w.ref();
        w.postMessage({ id, smiles });
      } catch (error) {
        inline = true;
        waiting.delete(id);
        clearTimeout(timer);
        work(smiles).then(resolve, reject);
      }
    });

  return async function shape(input) {
    const smiles = String(input).trim();
    if (cache.has(smiles)) return cache.get(smiles);
    const result = await work(smiles);
    if (cache.size >= KEEP) cache.delete(cache.keys().next().value);
    cache.set(smiles, result);
    return result;
  };
}
