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

export const registerColumns = {
  invoice: [["invoice_no"], ["client"], ["amount"], ["due_date"], ["status"]],
  leads: [["name"], ["email", "phone"], ["last_contact"], ["status"]],
};
const reservedHeaders = new Set(["__proto__", "prototype", "constructor"]);

export function readRegister(cells, spec) {
  if (cells.length < 2) throw Error("Include column names and at least one record.");
  const headings = cells[0].map((value) => {
    const raw = cleanText(value)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const key = raw.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const heading = Object.hasOwn(spec.aliases, key) ? spec.aliases[key] : key;
    if (reservedHeaders.has(raw) || reservedHeaders.has(heading))
      throw Error("Rename reserved column “" + cleanText(value) + "” before importing.");
    return heading;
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

const validDays = (n) => Number.isInteger(n) && n >= 1 && n <= 365;
const registerKeys = ["records", "edits", "languages", "selectedIndex", "asOf", "savedDay", "threshold"];
const plainRecord = (value) =>
  !!value &&
  typeof value === "object" &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

// Validate the stored shape, never the calculated eligibility. Incomplete invoice
// details, opt-outs and other held rows are valid register data that must survive backup.
export function validateRegisterBackup(id, data) {
  if (id !== "invoice" && id !== "leads") throw Error("Unknown register.");
  const bad = () => {
    const name = id === "invoice" ? "invoice" : "lead";
    throw Error("The saved " + name + " register could not be read. Restore a verified backup to continue.");
  };
  if (
    !plainRecord(data) ||
    Object.keys(data).length !== registerKeys.length ||
    !registerKeys.every((key) => Object.hasOwn(data, key))
  )
    bad();
  const { records, selectedIndex, edits, languages, threshold } = data;
  if (!Array.isArray(records) || records.length > 5000) bad();
  // An import permits 200 columns. Manual edits can add missing register fields.
  const headers = new Set();
  for (const record of records) {
    if (!plainRecord(record)) bad();
    for (const key of Object.keys(record)) {
      if (reservedHeaders.has(key) || !/^[a-z0-9][a-z0-9_]*$/.test(key) || typeof record[key] !== "string")
        bad();
      headers.add(key);
      if (headers.size > 220) bad();
    }
    if (registerColumns[id].some((group) => !group.some((key) => Object.hasOwn(record, key)))) bad();
  }
  const inRange = (i) => Number.isInteger(i) && i >= 0 && i < records.length;
  if (selectedIndex !== null && !inRange(selectedIndex)) bad();
  if (!Array.isArray(languages) || languages.length > records.length) bad();
  const languageKeys = new Set();
  for (const pair of languages) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !inRange(pair[0]) ||
      languageKeys.has(pair[0]) ||
      !["en", "af"].includes(pair[1])
    )
      bad();
    languageKeys.add(pair[0]);
  }
  if (!Array.isArray(edits) || edits.length > 2 * records.length) bad();
  const editKeys = new Set();
  for (const pair of edits) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      typeof pair[0] !== "string" ||
      !/^(0|[1-9]\d*)-(en|af)$/.test(pair[0]) ||
      !inRange(Number(pair[0].split("-")[0])) ||
      editKeys.has(pair[0]) ||
      typeof pair[1] !== "string" ||
      pair[1].length > 3000
    )
      bad();
    editKeys.add(pair[0]);
  }
  if (id === "leads" ? !validDays(threshold) : threshold !== null) bad();
  for (const day of [data.asOf, data.savedDay]) {
    if (typeof day !== "string" || age(day, day) !== 0) bad();
  }
  return data;
}

export function restoreRegister(saved, spec, profile = {}, today = todaySA()) {
  const initialDays =
    spec.threshold && validDays(profile.followUpDays) ? profile.followUpDays : spec.threshold;
  const fresh = {
    records: [],
    edits: [],
    languages: [],
    selectedIndex: null,
    asOf: today,
    savedDay: today,
    threshold: initialDays ?? null,
  };
  if (saved == null) return fresh;
  validateRegisterBackup(spec.id, saved);
  return {
    ...saved,
    records: saved.records.map((row) => (spec.prepare ? spec.prepare({ ...row }) : { ...row })),
    // A past preview date must never silently become today's action date.
    asOf: saved.savedDay === today ? saved.asOf : today,
    savedDay: today,
  };
}

export function signDraft(text, profile) {
  if (!profile) return text;
  const footer = [profile.name, profile.contact].map(cleanText).filter(Boolean).join("\n");
  return footer ? text + "\n\n" + footer : text;
}

function aiFields(spec, row, money) {
  if (spec.id === "invoice")
    return {
      "[CUSTOMER]": row.name,
      "[INVOICE]": row.detail,
      "[AMOUNT]": money(row.amount),
      "[DUE]": row.due,
    };
  const fields = {};
  if (row.name !== "Unnamed enquiry") fields["[CUSTOMER]"] = row.name;
  if (row.topic) fields["[TOPIC]"] = row.topic;
  return fields;
}

// Compose from a small vocabulary of fixed phrases only. Never redact by
// replacing strings in a free-form draft, which could leak notes or identifiers.
export function registerPrompt(spec, row, lang, industry) {
  if (!row.ready) throw Error("This record is on hold.");
  const task =
    spec.id === "invoice"
      ? "Write a " +
        ["", "friendly first", "second", "firm final"][row.stage] +
        " invoice reminder. Mention the outstanding amount and due date. Ask for payment timing or a reference if already paid. Avoid legal threats, bank details, penalties or invented deadlines."
      : "Write a friendly follow-up about a previous enquiry. Ask one useful question. Let the customer decline further follow-up. Do not promise a price or appointment.";
  const fields = Object.keys(aiFields(spec, row, () => ""));
  return [
    task,
    "Use " + (lang === "af" ? "natural Afrikaans" : "South African English") + " and keep it under 90 words.",
    industryHint(industry),
    fields.length
      ? "Keep the brackets and use each of these placeholders exactly once. " + fields.join(", ") + "."
      : "Do not add a name or invent enquiry details.",
    "Return only the message body. No subject, signature, contact details, numbers, dates or extra placeholders. I will check the result and add the details locally. Do not contact anyone.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function applyDraftTemplate(text, spec, row, profile, ui) {
  if (!row.ready) throw Error("This record is on hold.");
  const fields = aiFields(spec, row, ui.money);
  const reply = text.trim();
  const keys = Object.keys(fields);
  const tokens = reply.match(/\[[^\]]*\]/g) || [];
  if (
    !reply ||
    /[\[\]]/.test(reply.replace(/\[[^\]]*\]/g, "")) ||
    tokens.length !== keys.length ||
    !keys.every((k) => tokens.includes(k))
  )
    throw Error("Keep each required placeholder exactly once. " + keys.join(", "));
  if (/[\d@]|https?:\/\/|[\u202a-\u202e\u2066-\u2069]/iu.test(reply))
    throw Error("Remove added numbers, links or email addresses. Your details are filled in here.");
  const filled = signDraft(
    reply.replace(/\[[^\]]*\]/g, (token) => fields[token]),
    profile,
  );
  if (filled.length > 3000) throw Error("Shorten the response and try again.");
  return filled;
}

function industryHint(industry) {
  const sectors = {
    trades: "trades and repairs",
    creative: "creative studio",
    professional: "professional services",
    retail: "retail",
    hospitality: "hospitality",
    logistics: "delivery and logistics",
    education: "education",
    wellness: "wellness",
    property: "property",
  };
  return Object.hasOwn(sectors, industry)
    ? "Use the tone of a " + sectors[industry] + " business, without inventing any job details."
    : "";
}

export function mountRegister(root, ui, spec) {
  const { icon, escape: esc } = ui;
  const business = ui.business;
  const profile = business?.profile;
  const invoice = spec.id === "invoice";
  let state;
  try {
    state = restoreRegister(business?.saved, spec, profile);
  } catch (error) {
    root.innerHTML = `<p class="notice warn" role="alert">${esc(error.message)}</p>`;
    return;
  }
  let asOf = state.asOf;
  let threshold = state.threshold ?? spec.threshold;
  let source = business ? state.records : readRegister(ui.parseCSV(spec.sampleCSV), spec);
  let example = !business;
  let rows = [],
    selected,
    undo;
  let lang = "en";
  let reading = 0;
  const edits = new Map(state.edits);
  const languages = new Map(state.languages);
  function save() {
    if (!business) return;
    business.save({
      records: source.slice(),
      asOf,
      savedDay: todaySA(),
      threshold: threshold ?? null,
      selectedIndex: selected?.index ?? null,
      edits: [...edits],
      languages: [...languages],
    });
  }
  const get = (name) => root.querySelector("[data-reg=" + name + "]");
  const currency = (amount) => ui.money(amount).replace(/\.00$/, "");
  root.innerHTML = `
    <div class="workspace reg-shell reg-${spec.id}">
      <section class="panel">
        <div class="panel-head">
          <h2>${spec.title}</h2>
          <div class="row">
            ${business ? `<button type="button" class="btn primary small" data-reg="add">${icon("plus", 15)} Add ${spec.label}</button>` : ""}
            <button class="btn small" data-reg="import" aria-expanded="false">${icon("upload", 15)} Import CSV</button>
          </div>
        </div>
        <div class="panel-body stack">
          ${business ? '<form data-reg="recordForm" class="reg-form stack" autocomplete="off" hidden></form>' : ""}
          <div data-reg="editor" class="reg-editor stack" hidden>
            <div class="spread">
              <button class="btn small" data-reg="browse">${icon("folder-open", 15)} Choose file</button>
              <input data-reg="file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" hidden>
              <button class="btn ghost small" data-reg="sampleFile">${icon("download", 15)} ${business ? "Blank CSV" : "Sample CSV"}</button>
            </div>
            <label class="field">Paste a spreadsheet or CSV
              <textarea data-reg="csv" rows="5" spellcheck="false"></textarea>
            </label>
            <div class="hint">${spec.importGuide}${business && !invoice ? " Rows without a contact preference stay on hold. Edit the lead after checking permission." : ""}</div>
            ${
              business
                ? `<div data-reg="importOptions" class="stack" hidden>
              <label class="field">How to import<select data-reg="mode"><option value="append">Add to my register</option><option value="replace">Replace my register</option></select></label>
              <label data-reg="replace" class="notice warn reg-check" hidden>
                <input type="checkbox" data-reg="confirm">
                <span>I saved the records and edited drafts I need. Replace this register. ${invoice ? "Include any payment and reminder history in the new file." : "Previous opt-outs and uncertain preferences stay on hold."}</span>
              </label>
            </div>`
                : ""
            }
            <p data-reg="error" class="notice warn" role="alert" hidden></p>
            <div class="row">
              <button class="btn primary small" data-reg="load">Use these records</button>
              <button class="btn ghost small" data-reg="cancel">Cancel</button>
            </div>
          </div>
          ${business ? `<div class="reg-welcome" data-reg="welcome"><h3>Start your ${spec.label} register</h3><p>${spec.blankHint}</p><p class="hint">Choose Import CSV to download the column layout or paste rows, including headings.</p></div>` : ""}
          <div class="reg-filters" data-reg="filters">
            <label class="field">Review date<input type="date" data-reg="date" value="${asOf}" required></label>
            ${spec.threshold ? '<label class="field">Days without contact<input data-reg="days" type="number" min="1" max="365" step="1" value="' + threshold + '" required></label>' : ""}
            ${business ? '<button class="btn ghost small" data-reg="today">Today</button>' : `<button class="btn ghost small" data-reg="reset">${icon("rotate-ccw", 14)} Load example</button>`}
          </div>
          <div data-reg="summary" class="reg-summary" aria-live="polite"></div>
          <div class="reg-caption spread"><span data-reg="label"></span><span data-reg="skipped"></span></div>
          ${business ? '<label class="field" data-reg="searchField">Find a record<input type="search" placeholder="Search by name, reference or contact" data-reg="search" maxlength="120"></label>' : ""}
          <div class="reg-list" data-reg="list" role="group" aria-label="${spec.title}"></div>
          <div class="row reg-downloads" data-reg="downloads">
            <button class="btn small" data-reg="export">${icon("download", 15)} Updated CSV</button>
            <button class="btn small" data-reg="queue">${icon("list-checks", 15)} Review list</button>
          </div>
          <div class="hint" data-reg="rules">${spec.ruleNote} Updated CSV saves records and language for re-import. ${business ? "Download the Review list to keep drafts before editing a record, marking it or replacing the register." : "Save edited drafts separately with Review list before marking a row, changing date or loading other records."}</div>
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
  // New entries, imports and edits all feed the same checks, including matching
  // opt-outs, previous reminders, disputes and grouped duplicate records.
  function openRecord(index) {
    const editing = index != null;
    const original = editing ? source[index] : {};
    const form = get("recordForm");
    const lead = !invoice && editing ? rows.find((r) => r.index === index) : null;
    const needsConsentCheck = lead && (lead.preference !== "unflagged" || lead.reason === "Do not contact");
    const fields = [
      ...spec.fields,
      [
        "language",
        "Draft language",
        [
          ["en", "English"],
          ["af", "Afrikaans"],
        ],
      ],
      ["notes", "Private notes", "textarea"],
    ];
    const renderField = ([name, label, type, required]) => {
      const value =
        name === "language"
          ? editing
            ? language(rows.find((r) => r.index === index))
            : profile.language
          : (original[name] ?? "");
      const attrs = `name="${name}"${required ? " required" : ""}`;
      let input;
      if (Array.isArray(type)) {
        const choices = [...type];
        if (value && !choices.some(([key]) => key === value)) choices.unshift([value, "Imported · " + value]);
        if (editing && !value && required) choices.unshift(["", "Choose a value"]);
        input = `<select ${attrs}>${choices.map(([key, text]) => `<option value="${esc(key)}"${key === value ? " selected" : ""}>${esc(text)}</option>`).join("")}</select>`;
      } else if (type === "textarea") {
        input = `<textarea ${attrs} rows="2" maxlength="1500">${esc(value)}</textarea>`;
      } else {
        const suggest = name === "amount" ? ' inputmode="decimal" placeholder="0.00"' : "";
        input = `<input ${attrs} type="${type}" value="${esc(value)}" maxlength="300"${suggest}>`;
      }
      return `<label class="field${type === "textarea" ? " reg-span" : ""}">${label}${input}</label>`;
    };
    toggleImport(false);
    get("add").disabled = get("import").disabled = true;
    for (const key of [
      "filters",
      "summary",
      "label",
      "skipped",
      "list",
      "searchField",
      "downloads",
      "welcome",
      "rules",
      "change",
      "up",
    ])
      get(key).hidden = true;
    get("preview").innerHTML =
      `<div class="reg-empty">${icon("pencil", 28)}<h3>${editing ? "Editing" : "Adding"} a record</h3><p class="muted">Save to check which messages are due. Drafts are for your review and nothing is sent.</p></div>`;
    form.hidden = false;
    form.innerHTML = `
      <h3>${editing ? "Edit" : "New"} ${spec.label}</h3>
      <p class="hint">${spec.entryHint}</p>
      <div class="reg-fields">${fields.map(renderField).join("")}</div>
      ${editing && needsConsentCheck ? '<label class="notice warn reg-check"><input type="checkbox" data-reg="preferenceCheck"><span>If changing a restriction, I checked the contact details and the latest permission. Additional restrictions in imported columns still apply.</span></label>' : ""}
      ${editing && ["en", "af"].some((code) => edits.has(index + "-" + code)) ? '<p class="notice warn">Saving changes to this record will refresh its edited drafts. Cancel to copy your draft first.</p>' : ""}
      <p data-reg="formError" class="notice warn" role="alert" hidden></p>
      <div class="row"><button class="btn primary" type="submit">Save ${spec.label}</button><button class="btn" type="button" data-reg="dismiss">Cancel</button></div>`;
    form.oninput = () => business.pending?.(true);
    const closeForm = () => {
      business.pending?.(false);
      form.hidden = true;
      form.replaceChildren();
      get("add").disabled = get("import").disabled = false;
    };
    get("dismiss").onclick = () => {
      closeForm();
      rebuild(selected?.index);
      get("add").focus();
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      try {
        if (!editing && source.length >= 5000) throw Error("The register supports up to 5,000 records.");
        const entry = { ...original };
        for (const [key] of fields) entry[key] = form.elements.namedItem(key).value.trim();
        spec.validate(entry, asOf);
        if (
          !invoice &&
          needsConsentCheck &&
          !get("preferenceCheck").checked &&
          ["email", "phone", "status", "do_not_contact"].some((k) => (original[k] || "") !== entry[k])
        ) {
          throw Error("Check the previous contact restriction and confirm the change.");
        }
        if (
          invoice &&
          source.some(
            (item, i) =>
              i !== index && cleanText(item.invoice_no).toLowerCase() === entry.invoice_no.toLowerCase(),
          )
        ) {
          throw Error(
            "That invoice number is already in this register. Check the existing invoice before continuing.",
          );
        }
        const target = editing ? index : source.length;
        source[target] = entry;
        undo = null;
        edits.delete(target + "-en");
        edits.delete(target + "-af");
        languages.set(target, entry.language);
        get("search").value = "";
        closeForm();
        rebuild(target);
        save();
        ui.toast(editing ? "Record updated" : "Record added");
        get("preview").scrollIntoView({ block: "nearest" });
      } catch (error) {
        const errorBox = get("formError");
        if (!errorBox) {
          ui.toast(error.message);
          return;
        }
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      }
    };
    form.querySelector("input").focus();
  }
  function toggleImport(open) {
    reading++;
    get("editor").hidden = !open;
    get("import").setAttribute("aria-expanded", String(open));
    get("error").hidden = true;
    get("load").disabled = false;
    if (business) {
      get("importOptions").hidden = !source.length;
      get("mode").value = "append";
      get("confirm").checked = false;
      get("replace").hidden = true;
      get("add").disabled = open;
      get("welcome").hidden = open || !!source.length;
      if (get("edit")) get("edit").disabled = open;
    }
    if (open) get("csv").focus({ preventScroll: true });
  }
  function fileError(message) {
    get("error").textContent = message;
    get("error").hidden = false;
  }
  function replaceSource(items, isSample) {
    const adding = business && source.length && get("mode").value === "append";
    const next = adding
      ? source.concat(items)
      : business && spec.protect
        ? spec.protect(source, items)
        : items;
    if (next.length > 5000)
      throw Error(
        "This import would exceed the 5,000 record limit. Keep related records and exclusions together.",
      );
    if (new Set(next.flatMap((record) => Object.keys(record))).size > 200)
      throw Error("This import would exceed the 200 column limit.");
    source = next;
    example = isSample;
    if (!adding) {
      edits.clear();
      languages.clear();
    }
    if (business) get("search").value = "";
    undo = null;
    get("csv").value = "";
    get("file").value = "";
    toggleImport(false);
    rebuild();
    save();
    if (business) ui.toast(`${items.length} imported · ${source.length} in register`);
  }
  function drawList() {
    const filter = business ? get("search").value.trim().toLowerCase() : "";
    get("list").innerHTML = rows
      .map((row, index) =>
        filter &&
        ![row.name, row.detail, row.contact, row.context, row.reason, source[row.index].phone].some((v) =>
          cleanText(v).toLowerCase().includes(filter),
        )
          ? ""
          : `<button type="button" class="reg-entry ${row.ready ? "is-ready" : ""}" data-reg-index="${index}" aria-pressed="${row === selected}">
        <span class="reg-client"><b>${esc(row.name)}</b><small>${esc(row.detail)}</small></span>
        <span class="reg-side"><b>${esc(row.amount !== undefined ? currency(row.amount) : row.measure)}</b>
          <small>${esc(row.reason)}</small></span>
        ${icon("chevron-right", 15)}
      </button>`,
      )
      .join("");
    if (filter && !get("list").firstElementChild)
      get("list").innerHTML = '<p class="reg-none">No matches. Try another name or reference.</p>';
  }
  function language(row) {
    const preferred = business && !cleanText(source[row?.index]?.language) ? profile.language : row?.lang;
    return languages.get(row?.index) ?? (preferred === "af" ? "af" : "en");
  }
  function draft(row = selected) {
    const code = language(row);
    return edits.get(row.index + "-" + code) ?? signDraft(spec.compose(row, code, ui), profile);
  }
  function drawPreview() {
    const panel = get("preview");
    if (business && !source.length) {
      panel.innerHTML = `<div class="reg-empty">${icon("mail-open", 32)}<h3>Review before sending</h3>
       <p class="muted">${invoice ? "Check current balances and payment promises. Only eligible invoices produce a reminder." : "Each matching contact gets at most one draft. Opt-outs and closed enquiries stay on hold."}</p>
       <p class="hint">Drafts use ${esc(profile.name)} and your preferred language unless a record specifies its own.</p></div>`;
      return;
    }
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
      </div><p class="muted">${esc(row.context)}</p>${notes ? '<p class="hint"><strong>Record notes</strong> ' + esc(notes) + "</p>" : ""}
      ${business ? `<button type="button" class="btn small" data-reg="edit"${get("editor").hidden ? "" : " disabled"}>${icon("pencil", 14)} Edit ${spec.label}</button>` : ""}</div>`;
    function wireEdit() {
      if (business) get("edit").onclick = () => openRecord(row.index);
    }
    if (!row.ready) {
      panel.innerHTML =
        head +
        `<div class="notice">${esc(row.explain)}</div>` +
        (rows.some((r) => r.ready)
          ? '<div><button class="btn small" data-reg="back">Back to drafts</button></div>'
          : "");
      wireEdit();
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
      ${
        business
          ? `<details class="coach-detail reg-ai"><summary>Rewrite with my AI</summary>
        <p class="hint">Copy the instructions into a new chat. The prompt uses placeholders and leaves out customer details, amounts, notes and your edited draft. Paste the answer below to fill in details here.</p>
        <button type="button" class="btn small" data-reg="ai">${icon("copy", 15)} Copy AI prompt</button>
        <label class="field">AI reply<textarea rows="4" data-reg="answer" maxlength="3000"></textarea></label>
        <p class="hint">Check the result before copying. Applying it replaces this language’s draft.</p>
        <p class="notice warn" data-reg="aiError" role="alert" hidden></p>
        <button type="button" class="btn small" data-reg="apply">Apply to draft</button>
      </details>`
          : ""
      }
      ${spec.extra ? '<div class="reg-extra"><button class="btn small" data-reg="extra">' + icon(spec.extra.icon, 16) + " " + spec.extra.label + "</button></div>" : ""}`;
    wireEdit();
    const input = get("message");
    input.value = draft();
    input.oninput = () => {
      edits.set(row.index + "-" + lang, input.value);
      get("copy").disabled = !input.value.trim();
      save();
    };
    if (business) {
      get("ai").onclick = () => ui.copy(registerPrompt(spec, row, lang, profile.industry));
      get("apply").onclick = () => {
        try {
          input.value = applyDraftTemplate(get("answer").value, spec, row, profile, ui);
          input.oninput();
          get("answer").value = "";
          get("aiError").hidden = true;
          root.querySelector(".reg-ai").open = false;
          input.focus();
          ui.toast("Review the updated draft before copying.");
        } catch (err) {
          get("aiError").hidden = false;
          get("aiError").textContent = err.message;
        }
      };
    }
    get("copy").disabled = !input.value.trim();
    for (const code of ["en", "af"])
      get(code).onclick = () => {
        lang = code;
        languages.set(row.index, code);
        drawPreview();
        save();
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
    if (business) {
      undo.previousEdits = ["en", "af"]
        .map((code) => row.index + "-" + code)
        .filter((key) => edits.has(key))
        .map((key) => [key, edits.get(key)]);
      for (const [key] of undo.previousEdits) edits.delete(key);
    }
    source[row.index] = action.apply({ ...undo.original }, row, asOf);
    rebuild();
    save();
    if (example && action === spec.extra && row.detail === "F102" && !rows.some((r) => r.ready))
      ui.solved?.();
    get("undo").focus({ preventScroll: true });
  }
  function choose(row) {
    selected = row;
    lang = language(row);
    get("list")
      .querySelectorAll("[data-reg-index]")
      .forEach((button) => {
        button.setAttribute("aria-pressed", String(rows[Number(button.dataset.regIndex)] === row));
      });
    drawPreview();
    save();
  }
  function rebuild(restoreIndex) {
    rows = spec.analyse(source, asOf, threshold);
    const ready = rows.filter((r) => r.ready);
    selected = rows.find((r) => (business || r.ready) && r.index === restoreIndex) ?? ready[0];
    if (business) {
      const empty = !source.length;
      get("welcome").hidden = !empty;
      for (const key of ["summary", "label", "skipped", "list", "downloads", "up", "rules", "filters"])
        get(key).hidden = empty;
      get("searchField").hidden = source.length < 5;
      if (source.length < 5) get("search").value = "";
    }
    lang = language(selected);
    get("change").hidden = !undo;
    get("notice").textContent = undo?.message || "";
    get("label").textContent =
      (example ? "Example" : business ? "Your register" : "Imported") +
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
    for (const [key, value] of previous.previousEdits ?? []) edits.set(key, value);
    undo = null;
    rebuild(previous.index);
    save();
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
    if (edits.size)
      ui.toast(
        business
          ? "Check your saved drafts against the new review date."
          : "Review date changed. Drafts have been refreshed.",
      );
    if (!business) edits.clear();
    rebuild();
    save();
  };
  if (spec.threshold) {
    const days = get("days");
    days.oninput = () => {
      if (!days.validity.valid || days.valueAsNumber === threshold) return;
      threshold = days.valueAsNumber;
      rebuild(selected?.index);
      save();
    };
    days.onblur = () => {
      if (days.validity.valid) return;
      days.value = threshold;
      ui.toast("Enter 1 to 365 whole days. The previous valid value was restored.");
    };
  }
  if (business) {
    get("add").onclick = () => openRecord(null);
    get("today").onclick = () => {
      get("date").value = todaySA();
      get("date").onchange();
    };
    get("search").oninput = drawList;
    get("mode").onchange = () => {
      get("replace").hidden = get("mode").value !== "replace";
      get("confirm").checked = false;
      get("error").hidden = true;
    };
  }
  get("import").onclick = () => toggleImport(get("editor").hidden);
  get("cancel").onclick = () => toggleImport(false);
  get("sampleFile").onclick = () =>
    business
      ? ui.download(
          spec.id + "-template.csv",
          ui.csv([[...spec.fields.map((f) => f[0]), "language", "notes"]]),
          "text/csv",
        )
      : ui.download(spec.id + "-sample.csv", spec.sampleCSV, "text/csv");
  get("browse").onclick = () => get("file").click();
  get("csv").oninput = () => {
    reading++;
    get("load").disabled = false;
    get("error").hidden = true;
    if (business) get("confirm").checked = false;
  };
  get("file").onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const ticket = ++reading;
    get("error").hidden = true;
    get("csv").value = "";
    if (business) get("confirm").checked = false;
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
      const imported = readRegister(ui.parseCSV(text), spec);
      const data = business && spec.prepare ? imported.map(spec.prepare) : imported;
      if (business && source.length && get("mode").value === "replace" && !get("confirm").checked)
        throw Error("Save a copy of your register and confirm replacement, or add the new rows instead.");
      replaceSource(data, false);
    } catch (error) {
      fileError(error.message);
    }
  };
  if (!business)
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
  rebuild(state.selectedIndex);
  return () => {
    reading++;
  };
}
