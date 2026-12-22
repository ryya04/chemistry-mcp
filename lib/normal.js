// One spelling for a name, used when the table is built and when it is read.
const GREEK = { α: "alpha", β: "beta", γ: "gamma", δ: "delta", ε: "epsilon", κ: "kappa", λ: "lambda", μ: "mu", ω: "omega" };

export const normal = (name) =>
  String(name).normalize("NFKC").toLowerCase()
    .replace(/[αβγδεκλμω]/g, (c) => GREEK[c])
    .replace(/[‐‑‒–—−]/g, "-").replace(/[’′`]/g, "'").replace(/\s+/g, " ").trim();
