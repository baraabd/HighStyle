import type { Feature } from "./core.ts";
const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const search = el<HTMLInputElement>("#search"),
  filter = el<HTMLInputElement>("#filter"),
  input = el<HTMLTextAreaElement>("textarea"),
  form = el<HTMLFormElement>("form");
const tools: Record<string, Feature> = await (await fetch("/tools")).json();
let current = "",
  rows: unknown[] = [];
function render() {
  const results = el("#results");
  results.replaceChildren();
  if (current === "16" && rows.length) {
    const exportButton = document.createElement("button");
    exportButton.textContent = "Export CSV";
    exportButton.onclick = () => {
      const fields = [
        "period",
        "market",
        "blendedRoas",
        "contributionMarginEur",
        "contributionMarginPercent",
        "alertLowMargin",
      ];
      const lines = rows.map((row) =>
        fields.map((k) => (row as Record<string, unknown>)[k]).join(","),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([[fields.join(","), ...lines].join("\r\n")], {
          type: "text/csv",
        }),
      );
      a.download = "contribution.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    results.append(exportButton);
  }
  for (const row of rows.filter((r) =>
    JSON.stringify(r).toLowerCase().includes(filter.value.toLowerCase()),
  )) {
    const list = document.createElement("dl");
    for (const [key, value] of Object.entries(
      row && typeof row === "object" ? row : { value: row },
    )) {
      const term = document.createElement("dt"),
        detail = document.createElement("dd");
      term.textContent = key;
      detail.textContent =
        typeof value === "object"
          ? JSON.stringify(value, null, 2)
          : String(value);
      list.append(term, detail);
      if (key === "contributionMarginPercent" && typeof value === "number") {
        const bar = document.createElement("meter");
        bar.min = -100;
        bar.max = 100;
        bar.value = value;
        bar.setAttribute("aria-label", "Contribution margin percent");
        detail.append(" % ", bar);
      }
    }
    results.append(list);
  }
}
function select(id: string) {
  if (el<HTMLButtonElement>("form button").disabled) return;
  current = id;
  const tool = tools[id];
  el("h1").textContent = tool.title;
  el("p").textContent = tool.description;
  input.value = JSON.stringify(tool.example, null, 2);
  const panel = el("#preview");
  panel.replaceChildren();
  if (id === "06") {
    const ring = document.createElement("div");
    ring.className = "ring";
    const text = document.createElement("input"),
      font = document.createElement("select");
    text.setAttribute("aria-label", "Engraving");
    text.maxLength = 24;
    text.value = "Always";
    font.setAttribute("aria-label", "Typeface");
    for (const style of ["serif", "minimal", "script"])
      font.add(new Option(style, style));
    const refresh = () => {
      ring.className = "ring " + font.value;
      ring.textContent = text.value;
      input.value = JSON.stringify(
        {
          ...(tool.example as object),
          text: text.value,
          fontStyle: font.value,
        },
        null,
        2,
      );
    };
    text.oninput = font.onchange = refresh;
    panel.append(ring, text, font);
    refresh();
  }
  input.oninput = null;
  if (id === "04") {
    const fields = [
      ["analyticsStorage", "Analytics"],
      ["adStorage", "Advertising storage"],
      ["adUserData", "Ad matching"],
      ["adPersonalization", "Personalized ads"],
      ["marketingConsent", "Marketing emails"],
    ];
    const boxes = fields.map(([name, label]) => {
      const line = document.createElement("label"),
        box = document.createElement("input");
      box.type = "checkbox";
      box.name = name;
      line.append(box, label);
      panel.append(line);
      return box;
    });
    const sync = () => {
      input.value = JSON.stringify(
        Object.fromEntries(
          boxes.map((box) => [
            box.name,
            box.name === "marketingConsent"
              ? box.checked
              : box.checked
                ? "granted"
                : "denied",
          ]),
        ),
        null,
        2,
      );
    };
    for (const box of boxes) box.onchange = sync;
    for (const choice of [false, true]) {
      const button = document.createElement("button");
      button.textContent = choice ? "Allow all" : "Decline all";
      button.onclick = () => {
        boxes.forEach((box) => (box.checked = choice));
        sync();
      };
      panel.append(button);
    }
  }
  el("output").textContent = filter.value = "";
  rows = [];
  render();
  document
    .querySelectorAll("nav button")
    .forEach((button) =>
      button.setAttribute("aria-current", String(button.id === id)),
    );
}
for (const id of Object.keys(tools).sort()) {
  const button = document.createElement("button");
  button.id = id;
  button.textContent = id + "  " + tools[id].title;
  button.onclick = () => select(id);
  el("nav").append(button);
}
select("01");
search.oninput = () =>
  document
    .querySelectorAll<HTMLButtonElement>("nav button")
    .forEach(
      (b) =>
        (b.hidden = !b.textContent
          ?.toLowerCase()
          .includes(search.value.toLowerCase())),
    );
filter.oninput = render;
document.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search.focus();
  }
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const button = el<HTMLButtonElement>("form button"),
    status = el("output");
  button.disabled = true;
  status.textContent = "Working…";
  rows = [];
  render();
  try {
    const response = await fetch("/" + current, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(JSON.parse(input.value)),
    });
    const data = await response.json();
    if (!response.ok) {
      status.textContent = data.message;
      return;
    }
    rows = Array.isArray(data) ? data : [data];
    status.textContent = rows.length + " results";
    render();
  } catch {
    status.textContent = "Check JSON syntax and local connection.";
  } finally {
    button.disabled = false;
  }
};
