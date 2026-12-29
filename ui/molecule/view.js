// The page itself: shows one molecule, flat or in 3D, and redraws it when the
// width or a toggle changes. Knows nothing about where the molecule comes from.
import { draw } from "./draw.js";
import { element, paint, startView, turned } from "./space.js";

const $ = (selector) => document.querySelector(selector);
// [key, label, the view it belongs to, the group of which only one is on]
const TOGGLES = [
  ["groups", "Groups", "2d"],
  ["pairs", "Lone pairs", "2d"],
  ["carbons", "C and H", "2d"],
  ["numbers", "Numbers", "2d"],
  ["ball", "Ball and stick", "3d", "style"],
  ["stick", "Sticks", "3d", "style"],
  ["fill", "Spheres", "3d", "style"],
  ["hydrogens", "Hydrogens", "3d"],
];
const show = { groups: true, pairs: false, carbons: false, numbers: false, hydrogens: true, style: "ball" };
const ink = document.createElement("canvas").getContext("2d");
const canvas = Object.assign(document.createElement("canvas"), { tabIndex: 0 });
canvas.setAttribute("role", "img");
let molecule;
let drawnAt = 0;
let space = false; // the 3D view is open
let shape; // undefined, "loading", an Error, or the atoms and bonds
let loadShape;
let view = startView();

function measure(text, size, weight = 400) {
  const styles = getComputedStyle(document.documentElement);
  ink.font = `${weight} ${size}px ${styles.getPropertyValue(weight === 400 ? "--atom-font" : "--font")}`;
  return ink.measureText(text).width;
}

// C8H10N4O2 with its numbers lowered, and the charge raised.
function formula(node, text, charge) {
  node.replaceChildren();
  for (const [, letters, digits] of text.matchAll(/([A-Za-z]+)(\d*)/g)) {
    node.append(letters);
    if (digits) node.append(Object.assign(document.createElement("sub"), { textContent: digits }));
  }
  if (charge) node.append(Object.assign(document.createElement("sup"), { textContent: (Math.abs(charge) > 1 ? Math.abs(charge) : "") + (charge > 0 ? "+" : "−") }));
}

const message = (text) => $("#stage").replaceChildren(Object.assign(document.createElement("p"), { textContent: text }));

function renderSpace(width) {
  const ready = shape && shape.atoms;
  $("#notes").textContent = ready ? ["Drag to turn it.", ...(molecule.warnings ?? [])].join(" ") : "";
  if (!ready) {
    $("#key").replaceChildren();
    return message(shape instanceof Error ? shape.message : "Working out the 3D shape…");
  }
  const height = Math.round(Math.min(width * 0.72, 320));
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    Object.assign(canvas, { width: Math.round(width * dpr), height: Math.round(height * dpr) });
    Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
  }
  if (canvas.parentNode !== $("#stage")) $("#stage").replaceChildren(canvas);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(ctx, shape, { width, height, view, style: show.style, hydrogens: show.hydrogens });
  const present = [...new Set(shape.atoms.map(([e]) => e))].filter((e) => show.hydrogens || e !== "H" || shape.atoms.every(([other]) => other === "H"));
  $("#key").replaceChildren(
    ...present.map((e) => {
      const li = Object.assign(document.createElement("li"), { className: "element", textContent: element(e)[0] ?? e });
      li.style.setProperty("--dot", element(e)[1]);
      return li;
    }),
  );
}

function render() {
  if (!molecule) return;
  const width = $("#stage").clientWidth;
  if (!width) return;
  drawnAt = width;
  $("#stage").classList.toggle("space", space);
  if (space) return renderSpace(width);
  $("#notes").textContent = molecule.warnings?.join(" ") ?? "";
  const { svg, unnamed } = draw(molecule, { width, measure, show, groups: show.groups });
  $("#stage").innerHTML = svg;
  $("#key").replaceChildren(...unnamed.map((g) => Object.assign(document.createElement("li"), { className: `h${g.hue}`, textContent: g.string })));
}

function openSpace(on) {
  space = on;
  for (const button of $("#tools").children) {
    if (button.dataset.view) button.hidden = button.dataset.view !== (space ? "3d" : "2d");
    else button.setAttribute("aria-pressed", (button.dataset.key === "3d") === space);
  }
  if (space && (shape === undefined || shape instanceof Error) && loadShape) {
    const asked = molecule;
    shape = "loading";
    loadShape(molecule.smiles).then(
      (found) => found,
      (error) => (error instanceof Error ? error : new Error("The 3D shape could not be worked out.")),
    ).then((result) => {
      if (molecule !== asked) return; // another molecule has come since
      shape = result;
      render();
    });
  }
  render();
}

// `load(smiles)` fetches the 3D shape when someone asks for it; a molecule
// that carries its own `shape` needs none. With neither there is no 3D view.
export function showMolecule(data, { shape: load } = {}) {
  molecule = data;
  shape = data.shape;
  loadShape = load;
  space = false;
  view = startView();
  $("header").hidden = false;
  $("h1").textContent = data.title || data.name || "Molecule";
  document.title = $("h1").textContent;
  const b = document.createElement("b");
  formula(b, data.formula, data.charge);
  $("#facts").replaceChildren(b, ` · ${data.mass.toFixed(2)} g/mol`);
  $("#iupac").textContent = data.iupac && data.iupac.toLowerCase() !== $("h1").textContent.toLowerCase() ? data.iupac : "";
  data.alt = `2D structure of ${$("h1").textContent}`;
  canvas.setAttribute("aria-label", `3D model of ${$("h1").textContent}. Drag it, or press the arrow keys, to turn it.`);
  const useful = {
    groups: data.groups.length > 0,
    pairs: data.atoms.some((a) => a.e !== "C" && a.e !== "H"),
    carbons: data.atoms.length > 2 && data.atoms.some((a) => a.e === "C"),
    numbers: data.atoms.length > 1,
    ball: true, stick: true, fill: true,
    hydrogens: /H(?![a-z])/.test(data.formula) && data.atoms.some((a) => a.e !== "H"),
  };
  const make = (key, label, pressed) => {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: label });
    button.dataset.key = key;
    button.setAttribute("aria-pressed", pressed);
    return button;
  };
  const views = shape || load ? [["2d", "2D"], ["3d", "3D"]].map(([key, label]) => {
    const button = make(key, label, key === "2d");
    button.addEventListener("click", () => openSpace(key === "3d"));
    return button;
  }) : [];
  if (views.length) views[1].classList.add("last");
  $("#tools").hidden = false;
  $("#tools").replaceChildren(
    ...views,
    ...TOGGLES.filter(([key]) => useful[key]).map(([key, label, where, group]) => {
      const button = make(key, label, group ? show[group] === key : show[key]);
      button.dataset.view = where;
      button.hidden = where === "3d";
      button.addEventListener("click", () => {
        if (group) show[group] = key;
        else show[key] = !show[key];
        for (const other of $("#tools").children) {
          const [, , , its] = TOGGLES.find(([k]) => k === other.dataset.key) ?? [];
          if (other.dataset.view) other.setAttribute("aria-pressed", its ? show[its] === other.dataset.key : show[other.dataset.key]);
        }
        render();
      });
      return button;
    }),
  );
  render();
}

export function showMessage(text) {
  molecule = undefined;
  $("header").hidden = $("#tools").hidden = true;
  $("#key").replaceChildren();
  $("#notes").textContent = "";
  $("#stage").classList.remove("space");
  message(text);
}

export function restyle() {
  render();
}

// ---- Turning the 3D model ---------------------------------------------------
let held;
let frame = 0;
const turn = (right, down) => {
  view = turned(view, right, down);
  // One repaint a frame, however fast the pointer moves.
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    render();
  });
};
canvas.addEventListener("pointerdown", (event) => {
  if (event.button) return;
  held = { id: event.pointerId, x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  if (held?.id !== event.pointerId) return;
  // Dragging across the whole picture turns it about half way round.
  const per = Math.PI / Math.max(canvas.clientHeight, 120);
  turn((event.clientX - held.x) * per, (event.clientY - held.y) * per);
  Object.assign(held, { x: event.clientX, y: event.clientY });
});
for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => (held = undefined));
canvas.addEventListener("dblclick", () => {
  view = startView();
  render();
});
canvas.addEventListener("keydown", (event) => {
  const step = Math.PI / 12;
  const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
  if (event.key === "Home") view = startView();
  else if (!by) return;
  event.preventDefault();
  turn(...(by ?? [0, 0]));
});

new ResizeObserver(() => {
  if (molecule && $("#stage").clientWidth !== drawnAt) render();
}).observe($("#stage"));
