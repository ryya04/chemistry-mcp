// The page itself: shows one molecule, and redraws it when the width or a
// toggle changes. Knows nothing about where the molecule comes from.
import { draw } from "./draw.js";

const $ = (selector) => document.querySelector(selector);
const TOGGLES = [
  ["groups", "Groups"],
  ["pairs", "Lone pairs"],
  ["carbons", "C and H"],
  ["numbers", "Numbers"],
];
const show = { groups: true, pairs: false, carbons: false, numbers: false };
const ink = document.createElement("canvas").getContext("2d");
let molecule;
let drawnAt = 0;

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

function render() {
  if (!molecule) return;
  const width = $("#stage").clientWidth;
  if (!width) return;
  drawnAt = width;
  const { svg, unnamed } = draw(molecule, { width, measure, show, groups: show.groups });
  $("#stage").innerHTML = svg;
  $("#key").replaceChildren(...unnamed.map((g) => Object.assign(document.createElement("li"), { className: `h${g.hue}`, textContent: g.string })));
}

export function showMolecule(data) {
  molecule = data;
  $("header").hidden = false;
  $("h1").textContent = data.title || data.name || "Molecule";
  document.title = $("h1").textContent;
  const b = document.createElement("b");
  formula(b, data.formula, data.charge);
  $("#facts").replaceChildren(b, ` · ${data.mass.toFixed(2)} g/mol`);
  $("#iupac").textContent = data.iupac && data.iupac.toLowerCase() !== $("h1").textContent.toLowerCase() ? data.iupac : "";
  $("#notes").textContent = [...(data.warnings ?? []), ...(data.lookedUp === false ? ["Structure written by the assistant, not looked up."] : [])].join(" ");
  data.alt = `2D structure of ${$("h1").textContent}`;
  const useful = {
    groups: data.groups.length > 0,
    pairs: data.atoms.some((a) => a.e !== "C" && a.e !== "H"),
    carbons: data.atoms.length > 2 && data.atoms.some((a) => a.e === "C"),
    numbers: data.atoms.length > 1,
  };
  $("#tools").hidden = false;
  $("#tools").replaceChildren(
    ...TOGGLES.filter(([key]) => useful[key]).map(([key, label]) => {
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: label });
      button.setAttribute("aria-pressed", show[key]);
      button.addEventListener("click", () => {
        show[key] = !show[key];
        button.setAttribute("aria-pressed", show[key]);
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
  $("#stage").replaceChildren(Object.assign(document.createElement("p"), { textContent: text }));
}

export function restyle() {
  render();
}

new ResizeObserver(() => {
  if (molecule && $("#stage").clientWidth !== drawnAt) render();
}).observe($("#stage"));
