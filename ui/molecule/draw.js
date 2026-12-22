// Draws a molecule as SVG text. Positions come from the server in bond
// lengths, y down; everything here is in CSS pixels, so letters keep their
// size on a phone. No DOM: `measure(text, size)` is passed in.

const VALENCE = { N: 5, P: 5, As: 5, O: 6, S: 6, Se: 6, F: 7, Cl: 7, Br: 7, I: 7 };
const RAD = Math.PI / 180;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const f = (n) => Number(n.toFixed(2));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Colour stands for a family of groups (--h0 to --h5), the same in every
// molecule; the name on the drawing says which group. The first match wins.
const FAMILY = [
  /acid|carbox|ester|lactone|anhydride|acyl|carbonate|nitro$/i,
  /amine|ammonium|amide|lactam|imide|urea|guanidine|amidine|nitrile|imine|carbamate|azo|azide|oxime/i,
  / ring$/, // checked first: imidazole is a ring before it is an "imid"
  /alkene|alkyne|^enol/i,
  /thio|sulf|halide|fluoro|phosph/i,
  /alcohol|phenol|ether|epoxide|acetal|aldehyde|ketone|peroxide|hydrate|alkoxide/i,
];

const overlaps = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// How far to go from a box's inside point along a direction to leave the box.
function exit(box, px, py, dx, dy) {
  const tx = dx > 0 ? (box.x + box.w - px) / dx : dx < 0 ? (box.x - px) / dx : Infinity;
  const ty = dy > 0 ? (box.y + box.h - py) / dy : dy < 0 ? (box.y - py) / dy : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

// The middle of the widest gap between directions, and how wide it is.
function widestGap(angles, prefer = -90) {
  if (!angles.length) return { angle: prefer, width: 360 };
  const sorted = angles.map((a) => (a + 360) % 360).sort((a, b) => a - b);
  let best = { width: -1 };
  sorted.forEach((a, i) => {
    const width = i + 1 < sorted.length ? sorted[i + 1] - a : sorted[0] + 360 - a;
    if (width > best.width + 0.5) best = { angle: a + width / 2, width };
  });
  return best;
}

export function draw(mol, { width, measure, show = {}, groups: withGroups = true, shrink = 1 } = {}) {
  const { atoms, bonds, rings } = mol;
  const xs = atoms.map((a) => a.x);
  const ys = atoms.map((a) => a.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Room for letters past the outermost atoms, then as large as fits.
  const side = clamp(width * 0.07, 22, 56);
  const L = clamp((width - 2 * side) / Math.max(maxX - minX, 0.01), 13, 50) * shrink;
  const size = clamp(L * 0.36, 9, 17);
  const line = clamp(L * 0.036, 1, 1.75);
  const gap = L * 0.13; // between the lines of a double bond
  const P = atoms.map((a) => ({ x: (a.x - minX) * L, y: (a.y - minY) * L }));

  const nbr = atoms.map(() => []);
  bonds.forEach((b, i) => {
    nbr[b.a].push({ to: b.b, o: b.o, bond: i });
    nbr[b.b].push({ to: b.a, o: b.o, bond: i });
  });
  const toward = (i, j) => Math.atan2(P[j].y - P[i].y, P[j].x - P[i].x) / RAD;
  const directions = nbr.map((list, i) => list.map((n) => toward(i, n.to)));

  // ---- Atom labels ---------------------------------------------------------
  const cap = size * 0.72;
  const small = size * 0.72;
  const heavyShown = atoms.length <= 2;
  const labels = atoms.map((a, i) => {
    const plainCarbon = a.e === "C" && !a.q && !a.iso;
    if (plainCarbon && nbr[i].length && !heavyShown && !show.carbons) return undefined;
    const symbol = a.e === "H" && a.iso === 2 ? "D" : a.e === "H" && a.iso === 3 ? "T" : a.e;
    const iso = a.iso && symbol === a.e ? String(a.iso) : "";
    const h = a.h ?? 0;
    const charge = a.q ? (Math.abs(a.q) > 1 ? Math.abs(a.q) : "") + (a.q > 0 ? "+" : "−") : "";
    const w = measure(symbol, size);
    // The hydrogens go on the side with the most room; right, then left, when equal.
    let at;
    if (h) {
      // Water and the like read H2O, HCl; a lone C, N, P or B reads CH4, NH3.
      const lone = !nbr[i].length;
      const room = (angle) => Math.min(180, ...directions[i].map((d) => Math.abs(((d - angle + 540) % 360) - 180)));
      // Above or below only for an atom inside a chain or ring, with bonds both ways.
      const sides = [["right", 0, 25], ["left", 180, 24], ...(nbr[i].length > 1 ? [["down", 90, 0], ["up", -90, 0]] : [])];
      at = lone ? (["O", "S", "Se", "F", "Cl", "Br", "I"].includes(a.e) ? "left" : "right") : sides.map(([s, angle, bias]) => [s, room(angle) + bias]).sort((p, q) => q[1] - p[1])[0][0];
    }
    const hw = h ? measure("H", size) : 0;
    const nw = h > 1 ? measure(String(h), small) : 0;
    const cw = charge ? measure(charge, small) : 0;
    const iw = iso ? measure(iso, small) : 0;
    const { x, y } = P[i];
    const text = [];
    const boxes = [];
    const put = (string, left, base, px, kind) => {
      text.push({ string, x: left, y: base, px, kind });
      const ph = px * 0.74;
      boxes.push({ x: left - 1, y: base - ph - 1, w: measure(string, px) + 2, h: ph + 2 });
    };
    const base = y + cap / 2;
    put(symbol, x - w / 2, base, size);
    let right = x + w / 2;
    let left = x - w / 2;
    if (at === "right") {
      put("H", right + 0.5, base, size);
      right += hw + 0.5;
      if (nw) put(String(h), right, base + size * 0.22, small);
      right += nw;
    } else if (at === "left") {
      left -= hw + nw + 0.5;
      put("H", left, base, size);
      if (nw) put(String(h), left + hw, base + size * 0.22, small);
    } else if (at) {
      const hy = at === "down" ? base + cap + size * 0.2 : base - cap - size * (nw ? 0.34 : 0.2);
      put("H", x - hw / 2, hy, size);
      if (nw) put(String(h), x + hw / 2, hy + size * 0.22, small);
    }
    if (iso) put(iso, left - iw, base - size * 0.42, small);
    if (charge) put(charge, right + 0.5, base - size * 0.42, small, "charge");
    return { text, boxes, core: boxes[0], at };
  });

  const obstacles = labels.flatMap((l) => l?.boxes ?? []);
  const inside = (box, x, y, pad) => x > box.x - pad && x < box.x + box.w + pad && y > box.y - pad && y < box.y + box.h + pad;

  // Where a bond may start: past the letters it would otherwise run through.
  const trim = (i, j) => {
    const label = labels[i];
    const { x, y } = P[i];
    const dx = P[j].x - x;
    const dy = P[j].y - y;
    const len = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / len, dy / len];
    if (!label) return 0;
    const pad = size * 0.16 + 1;
    let t = 0;
    for (const box of label.boxes) {
      const grown = { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad };
      if (box === label.core) t = Math.max(t, exit(grown, x, y, ux, uy));
      else for (let s = t; s < len * 0.6; s += 0.5) if (inside(box, x + ux * s, y + uy * s, pad * 0.6)) t = s + 0.5;
    }
    return Math.min(t, len * 0.45);
  };

  // ---- Bonds ---------------------------------------------------------------
  const strokes = [];
  const fills = [];
  const seg = (x1, y1, x2, y2) => strokes.push(`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`);
  const samples = [];
  const centres = rings.map((r) => ({
    ...r,
    x: r.atoms.reduce((s, i) => s + P[i].x, 0) / r.atoms.length,
    y: r.atoms.reduce((s, i) => s + P[i].y, 0) / r.atoms.length,
  }));
  bonds.forEach((b) => {
    const [A, B] = [P[b.a], P[b.b]];
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const [ux, uy] = [(B.x - A.x) / len, (B.y - A.y) / len];
    const [nx, ny] = [-uy, ux];
    const ta = trim(b.a, b.b);
    const tb = trim(b.b, b.a);
    const at = (t, off) => [A.x + ux * t + nx * off, A.y + uy * t + ny * off];
    const run = (t1, t2, off) => seg(...at(t1, off), ...at(t2, off));
    for (let t = ta; t <= len - tb; t += 3) samples.push(at(t, 0));

    if (b.s === "up" || b.s === "down") {
      const half = L * 0.085;
      const end = len - tb;
      if (b.s === "up") {
        const p = [at(ta, line / 2), at(end, half), at(end, -half), at(ta, -line / 2)];
        fills.push(`M${p.map((q) => q.map(f).join(" ")).join("L")}Z`);
      } else {
        const n = Math.max(4, Math.round((end - ta) / Math.max(L * 0.095, 2.8)));
        for (let k = 0; k <= n; k++) {
          const t = ta + ((end - ta) * k) / n;
          const w = line * 0.6 + (half - line * 0.4) * (t / end);
          run(t, t, 0);
          strokes.pop();
          seg(...at(t, w), ...at(t, -w));
        }
      }
      return;
    }
    if (b.o === 3) {
      for (const off of [0, gap, -gap]) run(ta, len - tb, off);
      return;
    }
    if (b.o !== 2) return run(ta, len - tb, 0);
    if (b.s === "cross") {
      seg(...at(ta, gap / 2), ...at(len - tb, -gap / 2));
      seg(...at(ta, -gap / 2), ...at(len - tb, gap / 2));
      return;
    }
    // The second line goes inside a ring; on a chain, to the side with more
    // on it; and both lines straddle the middle when neither side wins.
    const ring = centres.filter((r) => r.atoms.includes(b.a) && r.atoms.includes(b.b)).sort((p, q) => (q.arom ? 1 : 0) - (p.arom ? 1 : 0) || p.atoms.length - q.atoms.length)[0];
    const sideOf = (x, y) => (x - A.x) * nx + (y - A.y) * ny;
    let s = 0;
    if (ring) s = Math.sign(sideOf(ring.x, ring.y));
    else if (nbr[b.a].length > 1 && nbr[b.b].length > 1) {
      for (const [end, other] of [[b.a, b.b], [b.b, b.a]]) for (const n of nbr[end]) if (n.to !== other) s += Math.sign(Math.round(sideOf(P[n.to].x, P[n.to].y)));
      const cumulated = [...nbr[b.a], ...nbr[b.b]].filter((n) => n.o === 2).length > 2;
      s = cumulated ? 0 : Math.sign(s) || 1;
    }
    if (!s) {
      run(ta, len - tb, gap / 2);
      run(ta, len - tb, -gap / 2);
      return;
    }
    run(ta, len - tb, 0);
    const short = L * 0.13;
    run(labels[b.a] ? ta : short, len - (labels[b.b] ? tb : short), s * gap);
    for (let t = ta; t <= len - tb; t += 4) samples.push(at(t, s * gap));
  });

  // ---- Small marks: R/S, E/Z, atom numbers, lone pairs ----------------------
  const clear = (box, pad = 1) => !obstacles.some((o) => overlaps(box, o, pad)) && !samples.some(([x, y]) => inside(box, x, y, pad + line));
  const marks = [];
  const markSize = clamp(size * 0.74, 9, 12);
  const mark = (string, i, kind, from) => {
    const w = measure(string, markSize);
    const h = markSize * 0.74;
    const gapAt = from ?? widestGap(directions[i]).angle;
    let last;
    for (let r = labels[i] ? size * 0.8 : 7; r < L * 1.1; r += 2) {
      for (const turn of [0, 15, -15, 30, -30, 50, -50, 75, -75, 110, -110, 150, -150, 180]) {
        const angle = (gapAt + turn) * RAD;
        const cx = (from === undefined ? P[i].x : i.x) + Math.cos(angle) * (r + w / 4);
        const cy = (from === undefined ? P[i].y : i.y) + Math.sin(angle) * r;
        const box = { x: cx - w / 2, y: cy - h / 2, w, h };
        last ??= box;
        if (clear(box)) {
          obstacles.push(box);
          marks.push({ string, x: box.x, y: box.y + h, kind });
          return;
        }
      }
    }
    obstacles.push(last);
    marks.push({ string, x: last.x, y: last.y + h, kind });
  };
  const dots = [];
  if (show.pairs) {
    atoms.forEach((a, i) => {
      const v = VALENCE[a.e];
      if (!v || !labels[i]) return;
      const pairs = Math.floor((v - (a.q ?? 0) - (a.h ?? 0) - nbr[i].reduce((s, n) => s + n.o, 0)) / 2);
      const d = size * 0.17;
      const taken = [...directions[i]];
      for (let k = 0; k < pairs; k++) {
        const choices = [];
        for (let angle = 0; angle < 360; angle += 15) {
          const t = exit(labels[i].core, P[i].x, P[i].y, Math.cos(angle * RAD), Math.sin(angle * RAD)) + size * 0.24;
          const cx = P[i].x + Math.cos(angle * RAD) * t;
          const cy = P[i].y + Math.sin(angle * RAD) * t;
          const box = { x: cx - d - 1, y: cy - d - 1, w: 2 * d + 2, h: 2 * d + 2 };
          const blocked = obstacles.some((o) => o !== labels[i].core && overlaps(box, o)) || samples.some(([x, y]) => inside(box, x, y, 1));
          const room = Math.min(180, ...taken.map((t2) => Math.abs(((t2 - angle + 540) % 360) - 180)));
          choices.push({ angle, cx, cy, box, score: Math.min(room, 90) - (blocked ? 500 : 0) + (angle % 90 === 0 ? 8 : 0) });
        }
        const best = choices.sort((p, q) => q.score - p.score)[0];
        if (best.score < -300) continue;
        taken.push(best.angle);
        obstacles.push(best.box);
        const [px, py] = [-Math.sin(best.angle * RAD) * d, Math.cos(best.angle * RAD) * d];
        dots.push([best.cx + px, best.cy + py], [best.cx - px, best.cy - py]);
      }
    });
  }
  atoms.forEach((a, i) => a.cip && mark(a.cip, i, "cip"));
  bonds.forEach((b) => {
    if (!b.ez) return;
    const mid = { x: (P[b.a].x + P[b.b].x) / 2, y: (P[b.a].y + P[b.b].y) / 2 };
    mark(b.ez, mid, "cip", toward(b.a, b.b) - 90);
  });
  if (show.numbers) atoms.forEach((a, i) => mark(String(i + 1), i, "number"));

  // ---- Functional groups ----------------------------------------------------
  const names = [...new Set(mol.groups.map((g) => g.name))];
  const hue = (name) => name.endsWith(" ring") ? 2 : Math.max(0, FAMILY.findIndex((pattern) => pattern.test(name)));
  const blobs = [];
  const tags = [];
  let unnamed = [];
  const box = { x1: 0, y1: 0, x2: (maxX - minX) * L, y2: (maxY - minY) * L };
  const grow = (r, pad = 0) => {
    box.x1 = Math.min(box.x1, r.x - pad);
    box.y1 = Math.min(box.y1, r.y - pad);
    box.x2 = Math.max(box.x2, r.x + r.w + pad);
    box.y2 = Math.max(box.y2, r.y + r.h + pad);
  };
  obstacles.forEach((o) => grow(o, 2));
  if (withGroups) {
    const wide = clamp(L * 0.62, 12, 30);
    const tinted = [];
    for (const group of mol.groups) {
      const inGroup = new Set(group.atoms);
      const d = [];
      const cover = []; // the stretches the tint runs along
      for (const i of group.atoms) {
        d.push(`M${f(P[i].x)} ${f(P[i].y)}h.01`);
        const h = labels[i]?.text.findIndex((t) => t.string === "H") ?? -1;
        if (h > 0) {
          const b = labels[i].boxes[h];
          const count = labels[i].text[h + 1]?.string;
          const sideways = labels[i].at === "left" || labels[i].at === "right";
          const past = sideways && Number(count) > 1 ? b.w * 0.5 : 0;
          cover.push([P[i], { x: b.x + b.w / 2 + past, y: sideways ? P[i].y : b.y + b.h / 2 }]);
        }
        grow({ x: P[i].x, y: P[i].y, w: 0, h: 0 }, wide / 2);
      }
      for (const b of bonds) if (inGroup.has(b.a) && inGroup.has(b.b)) cover.push([P[b.a], P[b.b]]);
      if (group.kind === "ring") d.splice(0, d.length, `M${group.atoms.map((i) => `${f(P[i].x)} ${f(P[i].y)}`).join("L")}Z`);
      else for (const [p, q] of cover) d.push(`M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}`);
      const half = group.kind === "ring" ? wide / 4 : wide / 2;
      for (const i of group.atoms) tinted.push({ ...P[i], half });
      for (const [p, q] of cover) for (let t = 0; t <= 1; t += 0.1) tinted.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, half });
      blobs.push({ hue: hue(group.name), d: d.join(""), ring: group.kind === "ring", wide: group.kind === "ring" ? wide * 0.5 : wide });
    }
    for (const t of tinted) grow({ x: t.x, y: t.y, w: 0, h: 0 }, t.half);
    // Names stand beside their group. Repeats of one kind are named once.
    const tagSize = 12;
    const mid = (box.x1 + box.x2) / 2;
    const limits = { x1: Math.min(box.x1, mid - width / 2 + 2), x2: Math.max(box.x2, mid + width / 2 - 2) };
    const centre = { x: mid, y: (box.y1 + box.y2) / 2 };
    const reach = wide / 2 + 5;
    // Fewest atoms first: a lone OH has fewer places for its name than a ring.
    const order = names.map((name) => mol.groups.filter((g) => g.name === name)).sort((a, b) => a[0].atoms.length - b[0].atoms.length);
    for (const same of order) {
      const string = same[0].name + (same.length > 1 ? ` ×${same.length}` : "");
      const w = measure(string, tagSize, 500);
      const h = 11;
      let best;
      for (const g of same) {
        const c = { x: g.atoms.reduce((s, i) => s + P[i].x, 0) / g.atoms.length, y: g.atoms.reduce((s, i) => s + P[i].y, 0) / g.atoms.length };
        for (const i of g.atoms) {
          for (let turn = 0; turn < 360; turn += 15) {
            const [ux, uy] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
            for (let extra = 0; extra <= 40; extra += 5) {
              const r = (g.kind === "ring" ? wide / 4 + 5 : reach) + extra;
              const cx = P[i].x + ux * r + (Math.abs(ux) < 0.2 ? 0 : (Math.sign(ux) * w) / 2);
              const cy = P[i].y + uy * r + (uy * h) / 2;
              const tag = { x: cx - w / 2, y: cy - h / 2, w, h };
              if (tag.x < limits.x1 || tag.x + w > limits.x2 || !clear(tag, 3)) continue;
              const blobbed = tinted.some((n) => inside(tag, n.x, n.y, n.half + 2));
              if (blobbed) continue;
              // Close, on the outer side of the group, and not sticking far out.
              const outward = ux * Math.sign(c.x - centre.x) * 3 + uy * Math.sign(c.y - centre.y) * 3;
              const spill = Math.max(0, box.y1 - tag.y) + Math.max(0, tag.y + h - box.y2) + 0.3 * (Math.max(0, box.x1 - tag.x) + Math.max(0, tag.x + w - box.x2));
              const score = extra * 1.2 + spill * 0.35 - outward + Math.hypot(cx - c.x, cy - c.y) * 0.12;
              if (!best || score < best.score) best = { score, tag };
            }
          }
        }
      }
      if (!best) {
        unnamed.push({ string, hue: hue(same[0].name) });
        continue;
      }
      obstacles.push(best.tag);
      grow(best.tag, 2);
      tags.push({ string, hue: hue(same[0].name), x: best.tag.x, y: best.tag.y + h - 1.5 });
    }
    // Half on the drawing and half below would read as two different things.
    if (unnamed.length) {
      unnamed = names.map((name) => ({ string: name + (mol.groups.filter((g) => g.name === name).length > 1 ? ` ×${mol.groups.filter((g) => g.name === name).length}` : ""), hue: hue(name) }));
      tags.length = 0;
    }
  }

  const pad = 4;
  const w = box.x2 - box.x1 + 2 * pad;
  const h = box.y2 - box.y1 + 2 * pad;
  // Letters and tints stuck out further than expected: draw it a little smaller.
  if (w > width && shrink > 0.7) return draw(mol, { width, measure, show, groups: withGroups, shrink: shrink * Math.max(0.7, (width / w) * 0.98) });
  const out = [];
  for (const b of blobs.sort((p, q) => q.ring - p.ring)) {
    out.push(`<path class="blob h${b.hue}${b.ring ? " ring" : ""}" d="${b.d}" stroke-width="${f(b.wide)}"/>`);
  }
  out.push(`<path class="bond" d="${strokes.join("")}" stroke-width="${f(line)}"/>`);
  if (fills.length) out.push(`<path class="wedge" d="${fills.join("")}"/>`);
  for (const l of labels) for (const t of l?.text ?? []) out.push(`<text class="atom" x="${f(t.x)}" y="${f(t.y)}" font-size="${f(t.px)}">${esc(t.string)}</text>`);
  for (const [x, y] of dots) out.push(`<circle class="dot" cx="${f(x)}" cy="${f(y)}" r="${f(clamp(size * 0.085, 1, 1.5))}"/>`);
  for (const m of marks) out.push(`<text class="${m.kind}" x="${f(m.x)}" y="${f(m.y)}" font-size="${f(markSize)}">${esc(m.string)}</text>`);
  for (const t of tags) out.push(`<text class="tag h${t.hue}" x="${f(t.x)}" y="${f(t.y)}" font-size="12">${esc(t.string)}</text>`);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(box.x1 - pad)} ${f(box.y1 - pad)} ${f(w)} ${f(h)}" width="${f(w)}" height="${f(h)}" role="img" aria-label="${esc(mol.alt ?? "Molecule")}">${out.join("")}</svg>`,
    width: w,
    height: h,
    unnamed,
  };
}
