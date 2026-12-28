const dayMs = 86400000;

export function todaySA() {
  return new Date(Date.now() + 7200000).toISOString().slice(0, 10);
}

export function shiftDate(day, days) {
  return new Date(Date.parse(day) + days * dayMs).toISOString().slice(0, 10);
}

export function age(day, asOf) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) return null;
  if (new Date(day).toISOString().slice(0, 10) !== day) return null;
  return (Date.parse(asOf) - Date.parse(day)) / dayMs;
}

export function cleanText(value) {
  return String(value ?? "").trim();
}

export function readRegister(cells, spec) {
  if (cells.length < 2) throw Error("Include column names and at least one record.");
  const headings = cells[0].map((value) => {
    const key = cleanText(value)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return Object.hasOwn(spec.aliases, key) ? spec.aliases[key] : key;
  });
  if (headings.includes("") || new Set(headings).size !== headings.length) {
    throw Error(
      "Give each column a different name. Check for blank headings or two columns with the same meaning.",
    );
  }
  for (const required of spec.required) {
    if (!required.some((key) => headings.includes(key)))
      throw Error("Include a column called " + required.join(" or ") + ".");
  }
  const records = [];
  for (let index = 1; index < cells.length; index++) {
    const row = cells[index].map(cleanText);
    if (!row.some(Boolean)) continue;
    if (row.length !== headings.length)
      throw Error(
        "Row " +
          (index + 1) +
          " has " +
          row.length +
          " fields. Expected " +
          headings.length +
          ". Check the separator or quote values containing commas.",
      );
    records.push(Object.fromEntries(headings.map((key, col) => [key, row[col]])));
  }
  if (!records.length) throw Error("Include at least one record under the headings.");
  if (records.length > 5000)
    throw Error(
      "Use up to 5,000 rows. Keep all matching records in one file so holds and duplicates are detected.",
    );
  return records;
}

export function registerCsv(records, ui, languages = new Map()) {
  const headers = Array.from(new Set(records.flatMap((record) => Object.keys(record))));
  if (languages.size && !headers.includes("language")) headers.push("language");
  return ui.csv([
    headers,
    ...records.map((record, index) =>
      headers.map((key) =>
        key === "language" && languages.has(index) ? languages.get(index) : (record[key] ?? ""),
      ),
    ),
  ]);
}

export function mountRegister(root, ui, spec) {
  const { icon, escape: esc } = ui;
  let asOf = todaySA();
  let threshold = spec.threshold;
  let source = readRegister(ui.parseCSV(spec.sampleCSV), spec);
  let example = true;
  let rows = [],
    selected,
    undo;
  let lang = "en";
  let reading = 0;
  const edits = new Map();
  const languages = new Map();
  const get = (name) => root.querySelector("[data-reg=" + name + "]");
  const currency = (amount) => ui.money(amount).replace(/\.00$/, "");
  root.innerHTML = `
    <div class="workspace reg-shell reg-${spec.id}">
      <section class="panel">
        <div class="panel-head">
          <h2>${spec.title}</h2>
          <button class="btn small" data-reg="import" aria-expanded="false">${icon("upload", 15)} Import CSV</button>
        </div>
        <div class="panel-body stack">
          <div data-reg="editor" class="reg-editor stack" hidden>
            <div class="spread">
              <button class="btn small" data-reg="browse">${icon("folder-open", 15)} Choose file</button>
              <input data-reg="file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" hidden>
              <button class="btn ghost small" data-reg="sampleFile">${icon("download", 15)} Sample CSV</button>
            </div>
            <label class="field">Paste a spreadsheet or CSV
              <textarea data-reg="csv" rows="5" spellcheck="false"></textarea>
            </label>
            <div class="hint">${spec.importGuide}</div>
            <p data-reg="error" class="notice warn" role="alert" hidden></p>
            <div class="row">
              <button class="btn primary small" data-reg="load">Use these records</button>
              <button class="btn ghost small" data-reg="cancel">Cancel</button>
            </div>
          </div>
          <div class="reg-filters">
            <label class="field">Review date<input type="date" data-reg="date" value="${asOf}" required></label>
            ${spec.threshold ? '<label class="field">Days without contact<input data-reg="days" type="number" min="1" max="365" step="1" value="' + threshold + '" required></label>' : ""}
            <button class="btn ghost small" data-reg="reset">${icon("rotate-ccw", 14)} Load example</button>
          </div>
          <div data-reg="summary" class="reg-summary" aria-live="polite"></div>
          <div class="reg-caption spread"><span data-reg="label"></span><span data-reg="skipped"></span></div>
          <div class="reg-list" data-reg="list" role="group" aria-label="${spec.title}"></div>
          <div class="row reg-downloads">
            <button class="btn small" data-reg="export">${icon("download", 15)} Updated CSV</button>
            <button class="btn small" data-reg="queue">${icon("list-checks", 15)} Review list</button>
          </div>
          <div class="hint">${spec.ruleNote} Updated CSV saves records and language for re-import. Save edited drafts separately with Review list before marking a row, changing date or loading other records.</div>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head">
          <h2>${spec.draftTitle}</h2>
          <span class="tag" data-reg="ready" aria-live="polite"></span>
        </div>
        <div class="panel-body stack">
          <div class="reg-change spread" data-reg="change" hidden>
            <span data-reg="notice" role="status"></span>
            <button class="btn ghost small" data-reg="undo">Undo</button>
          </div>
          <div data-reg="preview" class="stack"></div>
          <button class="btn ghost small reg-up" data-reg="up">${icon("arrow-up", 15)} Back to register</button>
        </div>
      </section>
    </div>`;
  get("csv").placeholder = spec.sampleCSV.split(/\r?\n/)[0];
  function toggleImport(open) {
    reading++;
    get("editor").hidden = !open;
    get("import").setAttribute("aria-expanded", String(open));
    get("error").hidden = true;
    get("load").disabled = false;
    if (open) get("csv").focus({ preventScroll: true });
  }
  function fileError(message) {
    get("error").textContent = message;
    get("error").hidden = false;
  }
  function replaceSource(items, isSample) {
    source = items;
    example = isSample;
    edits.clear();
    languages.clear();
    undo = null;
    get("csv").value = "";
    get("file").value = "";
    toggleImport(false);
    rebuild();
  }
  function drawList() {
    get("list").innerHTML = rows
      .map(
        (row, index) =>
          `<button type="button" class="reg-entry ${row.ready ? "is-ready" : ""}" data-reg-index="${index}" aria-pressed="${row === selected}">
        <span class="reg-client"><b>${esc(row.name)}</b><small>${esc(row.detail)}</small></span>
        <span class="reg-side"><b>${esc(row.amount !== undefined ? currency(row.amount) : row.measure)}</b>
          <small>${esc(row.reason)}</small></span>
        ${icon("chevron-right", 15)}
      </button>`,
      )
      .join("");
  }
  function language(row) {
    return languages.get(row?.index) ?? row?.lang ?? "en";
  }
  function draft(row = selected) {
    const code = language(row);
    return edits.get(row.index + "-" + code) ?? spec.compose(row, code, ui);
  }
  function drawPreview() {
    const panel = get("preview");
    if (!selected) {
      panel.innerHTML = `<div class="reg-empty">${icon("circle-check", 32)}<h3>No drafts waiting</h3>
        <p class="muted">${spec.clearText}</p></div>`;
      return;
    }
    const row = selected;
    const notes = ["notes", "note", "notas", "nota"]
      .map((key) => source[row.index][key])
      .filter(Boolean)
      .join(" · ");
    const head = `<div class="reg-detail"><div class="spread">
      <h3>${esc(row.name)}</h3><span class="tag ${row.ready ? "success" : "warn"}">${esc(row.reason)}</span>
      </div><p class="muted">${esc(row.context)}</p>${notes ? '<p class="hint"><strong>Record notes</strong> ' + esc(notes) + "</p>" : ""}</div>`;
    if (!row.ready) {
      panel.innerHTML =
        head +
        `<div class="notice">${esc(row.explain)}</div>` +
        (rows.some((r) => r.ready)
          ? '<div><button class="btn small" data-reg="back">Back to drafts</button></div>'
          : "");
      if (get("back")) get("back").onclick = () => choose(rows.find((r) => r.ready));
      return;
    }
    panel.innerHTML =
      head +
      `
      <div class="spread">
        <div class="row reg-locales" role="group" aria-label="Draft language">
          <button class="btn small" aria-pressed="${lang === "en"}" data-reg="en">English</button>
          <button class="btn small" aria-pressed="${lang === "af"}" data-reg="af" lang="af">Afrikaans</button>
        </div>
        ${row.contact ? '<button class="btn small ghost reg-address" data-reg="address" aria-label="Copy ' + esc(row.contact) + '">' + icon("copy", 14) + " " + esc(row.contact) + "</button>" : ""}
      </div>
      <label class="field">Message to review
        <textarea data-reg="message" lang="${lang}" rows="7" maxlength="3000"></textarea>
      </label>
      <div class="row">
        <button class="btn primary" data-reg="copy">${icon("copy", 16)} Copy draft</button>
        <button class="btn" data-reg="sent">${icon("check", 16)} ${spec.sentLabel}</button>
      </div>
      <p class="hint">${spec.draftNote}</p>
      ${spec.extra ? '<div class="reg-extra"><button class="btn small" data-reg="extra">' + icon(spec.extra.icon, 16) + " " + spec.extra.label + "</button></div>" : ""}`;
    const input = get("message");
    input.value = draft();
    input.oninput = () => {
      edits.set(row.index + "-" + lang, input.value);
      get("copy").disabled = !input.value.trim();
    };
    get("copy").disabled = !input.value.trim();
    for (const code of ["en", "af"])
      get(code).onclick = () => {
        lang = code;
        languages.set(row.index, code);
        drawPreview();
        get(code).focus({ preventScroll: true });
      };
    get("copy").onclick = () => ui.copy(input.value);
    if (row.contact) get("address").onclick = () => ui.copy(row.contact);
    get("sent").onclick = () => act(spec.sent);
    if (spec.extra) get("extra").onclick = () => act(spec.extra);
  }
  function act(action) {
    const row = selected;
    undo = { index: row.index, original: source[row.index], message: action.feedback(row), lang };
    source[row.index] = action.apply({ ...undo.original }, row, asOf);
    rebuild();
    if (example && action === spec.extra && row.detail === "F102" && !rows.some((r) => r.ready))
      ui.solved?.();
    get("undo").focus({ preventScroll: true });
  }
  function choose(row) {
    selected = row;
    lang = language(row);
    get("list")
      .querySelectorAll("[data-reg-index]")
      .forEach((button, index) => {
        button.setAttribute("aria-pressed", String(rows[index] === row));
      });
    drawPreview();
  }
  function rebuild(restoreIndex) {
    rows = spec.analyse(source, asOf, threshold);
    const ready = rows.filter((r) => r.ready);
    selected = rows.find((r) => r.ready && r.index === restoreIndex) ?? ready[0];
    lang = language(selected);
    get("change").hidden = !undo;
    get("notice").textContent = undo?.message || "";
    get("label").textContent =
      (example ? "Example" : "Imported") +
      " · " +
      rows.length +
      " " +
      (rows.length === 1 ? spec.noun.slice(0, -1) : spec.noun);
    get("skipped").textContent = rows.length - ready.length + " held back";
    get("ready").classList.toggle("success", ready.length > 0);
    get("ready").textContent = ready.length + (ready.length === 1 ? " draft ready" : " drafts ready");
    get("summary").innerHTML = spec
      .summary(rows, ready, currency)
      .map(([label, value]) => "<div><span>" + esc(label) + "</span><b>" + esc(String(value)) + "</b></div>")
      .join("");
    drawList();
    drawPreview();
  }
  get("list").onclick = (event) => {
    const target = event.target.closest("[data-reg-index]");
    if (!target) return;
    choose(rows[Number(target.dataset.regIndex)]);
    if (example && selected.reason === "Duplicate") ui.solved?.();
    if (window.matchMedia("(max-width: 850px)").matches) get("preview").scrollIntoView({ block: "start" });
  };
  get("up").onclick = () => {
    get("summary").scrollIntoView({ block: "start" });
    (get("list").querySelector('[aria-pressed="true"]') ?? get("list").firstElementChild)?.focus({
      preventScroll: true,
    });
  };
  get("undo").onclick = () => {
    const previous = undo;
    if (!previous) return;
    source[previous.index] = previous.original;
    undo = null;
    rebuild(previous.index);
    get("message")?.focus({ preventScroll: true });
  };
  get("date").onchange = () => {
    if (!get("date").checkValidity() || age(get("date").value, asOf) === null) {
      get("date").value = asOf;
      return;
    }
    const nextDate = get("date").value;
    if (nextDate === asOf) return;
    asOf = nextDate;
    undo = null;
    if (edits.size) ui.toast("Review date changed. Drafts have been refreshed.");
    edits.clear();
    rebuild();
  };
  if (spec.threshold) {
    const days = get("days");
    days.oninput = () => {
      if (!days.validity.valid || days.valueAsNumber === threshold) return;
      threshold = days.valueAsNumber;
      rebuild(selected?.index);
    };
    days.onblur = () => {
      if (days.validity.valid) return;
      days.value = threshold;
      ui.toast("Enter 1 to 365 whole days. The previous valid value was restored.");
    };
  }
  get("import").onclick = () => toggleImport(get("editor").hidden);
  get("cancel").onclick = () => toggleImport(false);
  get("sampleFile").onclick = () => ui.download(spec.id + "-sample.csv", spec.sampleCSV, "text/csv");
  get("browse").onclick = () => get("file").click();
  get("csv").oninput = () => {
    reading++;
    get("load").disabled = false;
    get("error").hidden = true;
  };
  get("file").onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const ticket = ++reading;
    get("error").hidden = true;
    get("load").disabled = true;
    try {
      if (file.size > 3000000) throw Error("Choose a CSV smaller than 3 MB.");
      const content = await file.text();
      if (ticket === reading) get("csv").value = content;
    } catch (error) {
      if (ticket === reading) fileError(error.message);
    } finally {
      if (ticket === reading) {
        get("file").value = "";
        get("load").disabled = false;
      }
    }
  };
  get("load").onclick = () => {
    try {
      const text = get("csv").value;
      if (text.length > 3000000) throw Error("Paste up to 3 MB at a time.");
      const data = readRegister(ui.parseCSV(text), spec);
      replaceSource(data, false);
    } catch (error) {
      fileError(error.message);
    }
  };
  get("reset").onclick = () => {
    asOf = todaySA();
    get("date").value = asOf;
    if (spec.threshold) {
      threshold = spec.threshold;
      get("days").value = threshold;
    }
    replaceSource(readRegister(ui.parseCSV(spec.sampleCSV), spec), true);
  };
  get("export").onclick = () =>
    ui.download(spec.id + "-register-" + asOf + ".csv", registerCsv(source, ui, languages), "text/csv");
  get("queue").onclick = () =>
    ui.download(
      spec.id + "-review-" + asOf + ".csv",
      ui.csv([
        [
          "Source row",
          "Customer",
          "Record",
          spec.id === "invoice" ? "Amount (ZAR)" : "Days since contact",
          "Action",
          "Reason",
          "Details",
          "Draft",
        ],
        ...rows.map((row) => [
          row.index + 2,
          row.name,
          row.detail,
          spec.id === "invoice" ? row.amount : row.days,
          row.ready ? "Review" : "Hold",
          row.reason,
          row.ready ? row.context : row.explain,
          row.ready ? draft(row) : "",
        ]),
      ]),
      "text/csv",
    );
  rebuild();
  return () => {
    reading++;
  };
}
