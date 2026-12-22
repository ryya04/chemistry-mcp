// A page to try the drawing without a chat client: the real view, with a few
// molecules worked out beforehand by scripts/build-demo.js.
import { restyle, showMolecule } from "../molecule/view.js";

const nav = document.getElementById("pick");
const buttons = MOLECULES.map((m) => Object.assign(document.createElement("button"), { type: "button", textContent: m.title }));
const pick = (i) => {
  buttons.forEach((b, k) => b.setAttribute("aria-pressed", k === i));
  showMolecule(MOLECULES[i]);
};
buttons.forEach((b, i) => b.addEventListener("click", () => pick(i)));
nav.append(...buttons);
pick(0);
document.fonts?.ready.then(restyle);
