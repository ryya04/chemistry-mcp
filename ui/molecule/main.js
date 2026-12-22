// Connects the page to the chat client that embeds it (MCP Apps).
import { createBridge, PROTOCOL_VERSION } from "./bridge.js";
import { restyle, showMessage, showMolecule } from "./view.js";

const META_KEY = "chemistry-mcp/molecule";
const root = document.documentElement;

function applyContext(context = {}) {
  for (const [name, value] of Object.entries(context.styles?.variables ?? {})) {
    if (name.startsWith("--") && typeof value === "string") root.style.setProperty(name, value);
  }
  if (context.styles?.css?.fonts && !document.getElementById("host-fonts")) {
    document.head.append(Object.assign(document.createElement("style"), { id: "host-fonts", textContent: context.styles.css.fonts }));
  }
  if (context.theme === "light" || context.theme === "dark") root.style.colorScheme = context.theme;
  restyle();
}

let ready = false;
let height = 0;
function reportSize() {
  const now = Math.ceil(document.getElementById("app").getBoundingClientRect().height);
  if (!ready || now === height) return;
  height = now;
  bridge.notify("ui/notifications/size-changed", { height: now });
}

const bridge = createBridge({
  onNotification(method, params) {
    if (method === "ui/notifications/host-context-changed") applyContext(params);
    if (method === "ui/notifications/tool-cancelled") showMessage("Cancelled.");
    if (method === "ui/notifications/tool-result") {
      const data = params._meta?.[META_KEY];
      if (data) showMolecule(data);
      else showMessage(params.isError ? params.content?.[0]?.text ?? "That structure could not be drawn." : "The drawing did not arrive from the chat client.");
    }
  },
  onRequest(method) {
    if (method === "ui/resource-teardown") return {};
  },
});

showMessage("Drawing…");
bridge
  .request("ui/initialize", {
    protocolVersion: PROTOCOL_VERSION,
    appInfo: { name: "chemistry-mcp molecule", version: "0.1.0" },
    appCapabilities: { availableDisplayModes: ["inline"] },
  })
  .then((result) => {
    ready = true;
    applyContext(result.hostContext);
    bridge.notify("ui/notifications/initialized", {});
    new ResizeObserver(reportSize).observe(document.getElementById("app"));
  })
  .catch(() => {}); // no host answered: the page stays as it is
