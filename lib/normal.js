// One spelling for a name, used when the table is built and when it is read.
const GREEK = { α: "alpha", β: "beta", γ: "gamma", δ: "delta", ε: "epsilon", κ: "kappa", λ: "lambda", μ: "mu", ω: "omega" };

export const normal = (name) =>
  String(name).normalize("NFKC").toLowerCase()
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "") // invisible characters that come with pasted text
    .replace(/[αβγδεκλμω]/g, (c) => GREEK[c]).replace(/\.(alpha|beta|gamma|delta|omega)\./g, "$1")
    .replace(/[‐‑‒–—−]/g, "-").replace(/[’′`]/g, "'").replace(/\s+/g, " ").trim();
