// Paints a molecule's 3D shape on a 2D canvas: shaded balls and sticks, the
// far ones first. Positions come from the server in ångströms, y up, z toward
// the viewer. No DOM here apart from the context that is passed in.

// Colour stands for the element here, as on a model kit.
export const ELEMENTS = {
  H: ["Hydrogen", "#eeeeec", 1.1],
  C: ["Carbon", "#8b8d8f", 1.7],
  N: ["Nitrogen", "#3f66e0", 1.55],
  O: ["Oxygen", "#e23d32", 1.52],
  F: ["Fluorine", "#7fc94a", 1.47],
  P: ["Phosphorus", "#ea8a2a", 1.8],
  S: ["Sulfur", "#e3bd2c", 1.8],
  Cl: ["Chlorine", "#3fb950", 1.75],
  Br: ["Bromine", "#a8492f", 1.85],
  I: ["Iodine", "#8548b8", 1.98],
  B: ["Boron", "#e8a79b", 1.92],
  Si: ["Silicon", "#c9a86a", 2.1],
};
const OTHER = [undefined, "#c26fc8", 1.9];
export const element = (symbol) => ELEMENTS[symbol] ?? OTHER;

export const STYLES = {
  ball: { atom: (vdw) => vdw * 0.25, stick: 0.11 },
  stick: { atom: () => 0.17, stick: 0.17 },
  fill: { atom: (vdw) => vdw, stick: 0 },
};

const tones = new Map();
// A colour made lighter (k > 0) or darker (k < 0), then dimmed for depth.
function tone(hex, k, dim = 0) {
  const key = `${hex} ${Math.round(k * 40)} ${Math.round(dim * 40)}`;
  let made = tones.get(key);
  if (!made) {
    const to = k > 0 ? 255 : 0;
    const part = (at) => Math.round((parseInt(hex.slice(at, at + 2), 16) * (1 - Math.abs(k)) + to * Math.abs(k)) * (1 - dim));
    made = `rgb(${part(1)} ${part(3)} ${part(5)})`;
    tones.set(key, made);
  }
  return made;
}

const multiply = (a, b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const aboutX = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
const aboutY = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];

// Tipped a little, so depth shows before anyone has turned it.
export const startView = () => multiply(aboutX(0.3), aboutY(-0.35));
// The view after dragging by (right, down), in radians.
export const turned = (view, right, down) => multiply(multiply(aboutX(down), aboutY(right)), view);

export function paint(ctx, shape, { width, height, view, style = "ball", hydrogens = true }) {
  const { atom: atomRadius, stick } = STYLES[style];
  const shown = shape.atoms.map(([e]) => hydrogens || e !== "H" || shape.atoms.length === 1);
  // Lone hydrogens (H2, HCl) always show: without them nothing is left.
  for (const [a, b] of shape.bonds) if (!hydrogens && shape.atoms[a][0] === "H" && shape.atoms[b][0] === "H") shown[a] = shown[b] = true;
  const radius = shape.atoms.map(([e]) => atomRadius(element(e)[2]));

  // The same size whichever way it is turned: fit the ball it turns inside.
  let reach = 0.5;
  shape.atoms.forEach(([, x, y, z], i) => {
    if (shown[i]) reach = Math.max(reach, Math.hypot(x, y, z) + radius[i]);
  });
  const eye = reach * 4.5;
  const scale = ((Math.min(width, height) / 2 - 3) / reach) * (Math.sqrt(eye * eye - reach * reach) / eye);
  const P = shape.atoms.map(([, x, y, z]) => {
    const [X, Y, Z] = view.map((row) => row[0] * x + row[1] * y + row[2] * z);
    const k = (scale * eye) / (eye - Z);
    return { x: width / 2 + X * k, y: height / 2 - Y * k, z: Z, k };
  });
  // Further back is a little darker.
  const depth = (z) => 0.3 * Math.min(1, Math.max(0, (reach - z) / (2 * reach)));

  const items = [];
  shape.atoms.forEach(([e], i) => shown[i] && items.push({ z: P[i].z, i, e }));
  if (stick) {
    for (const [a, b, order] of shape.bonds) {
      if (!shown[a] || !shown[b]) continue;
      const mid = { x: (P[a].x + P[b].x) / 2, y: (P[a].y + P[b].y) / 2, z: (P[a].z + P[b].z) / 2, k: (P[a].k + P[b].k) / 2 };
      // Each half takes the colour of its own atom.
      for (const end of [a, b]) items.push({ z: (P[end].z + mid.z) / 2, from: P[end], to: mid, e: shape.atoms[end][0], order });
    }
  }
  items.sort((p, q) => p.z - q.z);

  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = "butt";
  for (const item of items) {
    const colour = element(item.e)[1];
    const dark = depth(item.z);
    if (item.i !== undefined) {
      const { x, y, k } = P[item.i];
      const r = Math.max(radius[item.i] * k, 0.75);
      const glow = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
      glow.addColorStop(0, tone(colour, 0.55, dark));
      glow.addColorStop(0.5, tone(colour, 0, dark));
      glow.addColorStop(1, tone(colour, -0.42, dark));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = tone(colour, -0.55, dark);
      ctx.stroke();
      continue;
    }
    const { from, to } = item;
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const length = Math.hypot(dx, dy);
    if (length < 0.2) continue;
    const [nx, ny] = [-dy / length, dx / length];
    const k = (from.k + to.k) / 2;
    const lines = Math.min(item.order, 3);
    const w = Math.max(2 * stick * k * (lines > 1 ? 0.62 : 1), 1);
    const apart = lines > 1 ? w * 1.25 : 0;
    for (let n = 0; n < lines; n++) {
      const off = (n - (lines - 1) / 2) * apart;
      const [x1, y1, x2, y2] = [from.x + nx * off, from.y + ny * off, to.x + nx * off, to.y + ny * off];
      // Lit from the upper left, like the balls.
      const lit = nx + ny < 0 ? 1 : -1;
      const across = ctx.createLinearGradient(x1 + nx * lit * (w / 2), y1 + ny * lit * (w / 2), x1 - nx * lit * (w / 2), y1 - ny * lit * (w / 2));
      across.addColorStop(0, tone(colour, 0.1, dark));
      across.addColorStop(0.3, tone(colour, 0.4, dark));
      across.addColorStop(0.65, tone(colour, 0, dark));
      across.addColorStop(1, tone(colour, -0.45, dark));
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = w;
      ctx.strokeStyle = across;
      ctx.stroke();
    }
  }
}
