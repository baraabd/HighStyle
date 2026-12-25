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
      if (key === "photo" && current === "20" && typeof value === "string") {
        const image = document.createElement("img");
        image.src = value;
        image.alt = String((row as { alt: string }).alt);
        image.width = 180;
        detail.replaceChildren(image);
      }
      if (key === "tracking_number" && typeof value === "string") {
        const copy = document.createElement("button");
        copy.textContent = "Copy";
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(value);
            copy.textContent = "Copied";
          } catch {
            copy.textContent = "Select number manually";
          }
        };
        detail.append(" ", copy);
      }
      if (
        key === "status" &&
        current === "03" &&
        (value === "failed" || value === "dead")
      ) {
        const retry = document.createElement("button");
        retry.textContent = "Retry";
        retry.onclick = () => {
          input.value = JSON.stringify({
            retryId: (row as { id: string }).id,
            hours: 168,
          });
          form.requestSubmit();
          input.value = JSON.stringify(tools["03"].example);
        };
        detail.append(" ", retry);
      }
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
function configurePanel(panel: HTMLElement, id: string, example: unknown) {
  const options: Record<string, string[]> = {
    kind: [
      "order_confirmation",
      "tracking_update",
      "abandoned_cart",
      "review_photo_request",
      "winback",
      "vip_nfc_reorder",
    ],
    currency: ["EUR", "SEK"],
    eventName: ["ViewContent", "AddToCart", "InitiateCheckout", "Purchase"],
    action:
      id === "18"
        ? ["preview", "createTestIntent"]
        : ["preview", "savePreference", "queue"],
  };
  if (id === "20") {
    const publish = document.createElement("button");
    publish.textContent = "Add approved photo";
    publish.onclick = () => {
      const photo = document.createElement("input");
      photo.type = "file";
      photo.accept = "image/png,image/jpeg,image/webp";
      photo.setAttribute("aria-label", "Review photo");
      const draft = {
        action: "publish",
        orderId: "",
        sku: "",
        material: "",
        size: "",
        stars: 5,
        alt: "",
        permission: false,
        photo: "",
      };
      panel.replaceChildren(photo);
      input.value = JSON.stringify(draft, null, 2);
      editFields(panel, draft, {});
      photo.onchange = async () => {
        const file = photo.files?.[0];
        if (!file) return;
        try {
          if (file.size > 5000000) throw Error();
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement("canvas");
          const scale = Math.min(
            1,
            640 / Math.max(bitmap.width, bitmap.height),
          );
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas
            .getContext("2d")!
            .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          const data = canvas.toDataURL("image/webp", 0.75);
          if (data.length > 300000) throw Error();
          input.value = JSON.stringify(
            { ...JSON.parse(input.value), photo: data },
            null,
            2,
          );
          el("output").textContent = "Ready for review";
        } catch {
          el("output").textContent = "Select a smaller valid photo";
          photo.value = "";
          input.value = JSON.stringify(draft);
        }
      };
    };
    panel.append(publish);
  }
  if (!["04", "06"].includes(id)) editFields(panel, example, options);
}
function editFields(
  panel: HTMLElement,
  example: unknown,
  options: Record<string, string[]>,
) {
  const grid = document.createElement("div");
  grid.className = "fields";
  const values = Array.isArray(example) ? example : [example];
  values.forEach((value, i) => {
    if (!value || typeof value !== "object") return;
    for (const [name, initial] of Object.entries(value)) {
      if (name === "photo" || (initial !== null && typeof initial === "object"))
        continue;
      const label = document.createElement("label");
      label.textContent =
        name === "permission"
          ? "Customer approved publication"
          : name.replace(/[A-Z]/g, (m) => " " + m.toLowerCase());
      const field = options[name]
        ? document.createElement("select")
        : document.createElement("input");
      if (field instanceof HTMLSelectElement)
        for (const option of options[name])
          field.add(new Option(option, option));
      else if (typeof initial === "boolean") {
        field.type = "checkbox";
        field.checked = initial;
      } else if (typeof initial === "number" || initial === null) {
        field.type = "number";
        field.step = "any";
      } else if (name === "start" || name === "end") field.type = "date";
      field.value = String(initial ?? "");
      field.oninput = () => {
        try {
          const data = JSON.parse(input.value);
          const row = Array.isArray(data) ? data[i] : data;
          row[name] =
            field instanceof HTMLInputElement && field.type === "checkbox"
              ? field.checked
              : field.type === "number"
                ? field.value === ""
                  ? null
                  : Number(field.value)
                : field.value;
          input.value = JSON.stringify(data, null, 2);
        } catch {
          el("output").textContent = "Check the advanced input";
        }
      };
      label.append(field);
      grid.append(label);
    }
  });
  if (grid.childElementCount) panel.append(grid);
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
  configurePanel(panel, id, tool.example);
  el<HTMLDetailsElement>("details").open = [
    "01",
    "07",
    "12",
    "13",
    "15",
    "17",
  ].includes(id);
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
