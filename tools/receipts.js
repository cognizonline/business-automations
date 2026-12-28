import { sameData } from "../shared.js";

export const sampleText = `KLOOF PAPER CO.
Gardens, Cape Town
TAX INVOICE  KP-0842
18/11/2026       14:07
--------------------------
2 x A4 copier paper 160.00
1 x Ink refill      240.00
--------------------------
Subtotal          R 400.00
VAT 15%           R  60.00
TOTAL             R 460.00
Paid by card      R 460.00`;

function decimal(value) {
  return value == null ? "" : (value / 100).toFixed(2);
}

// Parse only unambiguous values. Keep cents as integers throughout the ledger.
export function parseCents(raw) {
  let value = String(raw)
    .trim()
    .replace(/^(?:ZAR|R)\s*/i, "")
    .replace(/\s+/g, " ");
  if (!/^(?:\d+|\d{1,3}(?: \d{3})+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)(?:[.,]\d{1,2})?$/.test(value))
    return null;
  const fraction = value.match(/[.,](\d{1,2})$/);
  if (fraction) value = value.slice(0, -fraction[0].length);
  if (fraction && value.includes(fraction[0][0])) return null;
  if (!fraction && /[.,]\d{3}$/.test(value)) return null;
  const cents = Number(value.replace(/[ .,]/g, "")) * 100 + Number((fraction?.[1] || "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

function amountOnLine(line) {
  const match = line.match(
    /(?:^|[\s:=*])((?:(?:ZAR|R)\s*)?(?:\d{1,3}(?:[ .,'’]\d{3})+|\d+)(?:[.,]\d{1,2})?)\s*[*#]?$/i,
  );
  if (!match) return null;
  const prefix = line.slice(0, match.index + 1);
  // Never take the loose cents at the end of a broken scan ("R1 234, 50") as rand.
  if (/[-−(]\s*(?:R|ZAR)?\s*$|\d[.,]\s*$/i.test(prefix)) return null;
  const amount = parseCents(match[1].replace(/['’]/g, " "));
  return amount == null ? null : { amount, prefix };
}

function dateOnLine(line) {
  const match = line.match(/\b(\d{4}|\d{1,2})[.\/ -]([a-z]{3,9}|\d{1,2})[.\/ -](\d{4}|\d{2})\b/i);
  if (!match) return null;
  const yearFirst = match[1].length === 4;
  const year = yearFirst ? +match[1] : +match[3] + (match[3].length === 2 ? 2000 : 0);
  const day = yearFirst ? +match[3] : +match[1];
  const shortMonth = match[2].slice(0, 3).toLowerCase();
  const month =
    +match[2] ||
    { maa: 3, mrt: 3, mei: 5, okt: 10, des: 12 }[shortMonth] ||
    "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf(shortMonth) + 1;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 2199 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return null;
  return {
    iso: date.toISOString().slice(0, 10),
    ambiguous: !yearFirst && !!+match[2] && day <= 12 && month !== day,
  };
}

export function extractReceipt(input) {
  const lines = input
    .split(/\r?\n/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const notices = [];
  const explicit = lines.find((line) => /^(?:merchant|supplier|vendor|store)\s*[:=]/i.test(line));
  const supplier =
    explicit?.replace(/^[^:=]+[:=]\s*/, "") ||
    lines
      .slice(0, 5)
      .find(
        (line) =>
          /\p{L}{2,}/u.test(line) &&
          !dateOnLine(line) &&
          !/^\d+(?:[.,]\d+)?\s*%/.test(line) &&
          !/^(?:\W*)(?:(?:tax\s+)?invoice|receipt|(?:till )?slip|transaction|ref(?:erence)?|welcome|tel|phone|vat|btw|date|time|cashier|reg|branch|sub[ -]?totaa?l|(?:grand |net )?totaa?l|tax|amount|paid|card|change|cash|customer|www\.|copy)\b/i.test(
            line,
          ),
      ) ||
    "";
  const reference =
    lines
      .map(
        (line) =>
          line.match(
            /^(?:(?:tax\s+)?invoice|receipt|ref(?:erence)?|slip|transaction)\s*(?:(?:number|num|no|id)\.?\b)?\s*[:#.-]*\s*([a-z\d][\w/-]*\d[\w/-]*|\d)\b/i,
          )?.[1],
      )
      .find((value) => value && !dateOnLine(value)) || "";
  const dates = lines
    .filter((line) => !/\b(?:due|expiry|expires)\b/i.test(line))
    .map(dateOnLine)
    .filter(Boolean);
  const date = dates[0]?.iso || "";
  if (dates[0]?.ambiguous) notices.push("Check the date. We read the day before the month.");
  if (dates.some((item) => item.iso !== date)) notices.push("Several dates appear. Check the purchase date.");
  const totals = [],
    taxes = [],
    subtotals = [];
  let taxTable = false,
    net = null;
  for (const line of lines) {
    const found = amountOnLine(line);
    if (!found) continue;
    const { amount, prefix } = found;
    const label = line.replace(/\btotaal\b/gi, "total").replace(/\bbtw\b/gi, "VAT");
    if (/^net total\b/i.test(label)) {
      net = amount;
      continue;
    }
    if (/^sub[ -]?totaa?l\b|^total\s+(?:excl\w*|uitgesluit)\b/i.test(label)) {
      subtotals.push(amount);
      continue;
    }
    // "TOTAL INCL VAT" is the full charge. "TOTAL VAT" on its own is a tax line.
    if (
      /^(?:(?:grand|invoice|receipt|sale)\s+)?total\b|^(?:amount\s+(?:due|paid|payable)|balance due)\b/i.test(
        label,
      ) &&
      !/^total\s+(?:vat|tax)\b(?!\s+(?:incl\w*|ingesluit)\b)/i.test(label) &&
      !/^total\s+(?:items?|qty|quantity|units?|savings?|rounding|(?:\d+(?:[.,]\d+)?\s*%\s*)?discount)\b/i.test(
        label,
      )
    ) {
      totals.push(amount);
      continue;
    }
    if (
      /^(?:total\s+|\d+(?:[.,]\d+)?\s*%\s*)?(?:incl(?:udes?|uded|uding)?\.?\s+)?(?:vat|tax)\b/i.test(label) &&
      !/\b(?:invoice|reg(?:istration)?|number|no|nr|id)\b/i.test(label) &&
      (/[.,]\d{1,2}\s*[*#]?$/.test(line) || /(?:ZAR|R)\s*\d/i.test(line))
    ) {
      // A VAT summary can list net, tax and gross on one line. Never assume the last column is tax.
      if (/\d/.test(prefix.replace(/\d+(?:[.,]\d+)?\s*%/g, ""))) taxTable = true;
      else taxes.push(amount);
    }
  }
  const total = totals[0] ?? net;
  if (!totals.length && net != null)
    notices.push("Only a net total was found. Check the final amount charged, including any VAT.");
  const vat = taxes[0] ?? null;
  if (taxTable && vat == null)
    notices.push("The VAT row has several figures. Check the VAT column and enter only the tax shown.");
  if (new Set(totals).size > 1) notices.push("More than one total appears. Check which amount was charged.");
  if (new Set(taxes).size > 1)
    notices.push("Several tax amounts appear. Enter the combined VAT shown on the slip.");
  const subtotal = subtotals.length === 1 ? subtotals[0] : null;
  if (subtotal != null && vat != null && total != null && subtotal + vat !== total && subtotal !== total) {
    notices.push("Subtotal plus VAT differs from the total. Check for discounts or extra charges.");
  }
  const foreign =
    /\p{Sc}|\b(?:USD|EUR|GBP|AUD|CAD|NZD|CHF|INR|CNY|JPY|AED|KES|NGN|BWP|NAD|ZMW|ZWL|MZN|LSL|SZL|MWK|MUR|TZS|UGX|AOA)(?:\b|(?=\d))/iu.test(
      input,
    );
  if (foreign)
    notices.push("This list uses rand. Check the currency and enter verified ZAR values manually.");
  if (/\b(?:refund|credit note|reversal)\b/i.test(input))
    notices.push("Check for a refund. This list only handles positive expenses.");
  return {
    supplier,
    date,
    reference,
    subtotal: foreign ? null : subtotal,
    total: foreign ? null : total,
    vat: foreign ? null : vat,
    notices,
  };
}

const key = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, "");

export function duplicateStatus(entries, draft) {
  const same = entries.filter((row) => key(row.supplier) === key(draft.supplier));
  if (key(draft.reference) && same.some((row) => key(row.reference) === key(draft.reference)))
    return "reference";
  if (
    same.some(
      (row) =>
        row.date === draft.date &&
        row.total === draft.total &&
        (!key(row.reference) || !key(draft.reference)),
    )
  )
    return "possible";
  return "";
}

// Match the identity of the practice invoice even after small formatting or
// category changes. A matching amount or supplier alone is never enough.
const exampleReceipt = extractReceipt(sampleText);
function isExample(row) {
  return (
    key(row.supplier) === key(exampleReceipt.supplier) &&
    key(row.reference) === key(exampleReceipt.reference) &&
    row.date === exampleReceipt.date
  );
}

export function receiptExportEntries(entries) {
  const actual = entries.filter((row) => !isExample(row));
  return actual.length ? actual : entries;
}

export function receiptRows(entries, { business = false } = {}) {
  return [
    ["Date", "Supplier", "Receipt reference", "Category", "Total (ZAR)", "VAT shown (ZAR)"],
    ...(business ? entries : receiptExportEntries(entries)).map((row) => [
      row.date,
      row.supplier,
      row.reference,
      row.category,
      decimal(row.total),
      decimal(row.vat),
    ]),
  ];
}

let library;
async function scanReceipt(image, progress, signal) {
  const base = new URL("assets/ocr/", document.baseURI);
  const url = (file) => new URL(file, base).href;
  // A downloaded file cannot fetch sibling worker scripts. Its portable copy
  // carries the runtime and the trained data, without a server or network.
  const local = base.protocol === "file:" || !!window.cognizOfflineOCR;
  if (window.cognizOfflineOCR && window.Tesseract) library = Promise.resolve(window.Tesseract);
  if (!library) {
    library = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = url(local ? "local.js" : "tesseract.min.js");
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => {
        library = null;
        script.remove();
        reject(new Error("Could not load the local scanner. You can still paste text."));
      };
      document.head.append(script);
    });
  }
  const scanner = await library;
  signal.throwIfAborted();
  const portable = local && window.cognizOfflineOCR;
  if (local && !portable)
    throw new Error("The scanner files are missing. Open the complete download or paste receipt text.");
  const blobURL = portable
    ? URL.createObjectURL(new Blob([portable.worker], { type: "text/javascript" }))
    : null;
  let worker;
  let stopped = false;
  let timer;
  const failed = new Error("Could not read this photo. Try a clear, upright crop or paste the receipt text.");
  const stop = () => worker?.terminate();
  signal.addEventListener("abort", stop, { once: true });
  const read = async (reject) => {
    worker = await scanner.createWorker("eng", 1, {
      workerPath: blobURL || url("worker.min.js"),
      corePath: url("tesseract-core-lstm.wasm.js"),
      langPath: base.href,
      workerBlobURL: false,
      cacheMethod: "none",
      errorHandler: () => reject(failed),
      logger: (e) => {
        if (e.status === "recognizing text") progress(`Reading text · ${Math.round(e.progress * 100)}%`);
      },
    });
    if (signal.aborted || stopped) {
      stop();
      return;
    }
    await worker.setParameters({ tessedit_pageseg_mode: "6" });
    const canvas = document.createElement("canvas");
    const scale = Math.min(1.8, 1500 / image.naturalWidth, 3000 / image.naturalHeight);
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = await worker.recognize(canvas);
    if (!data.text.trim()) throw failed;
    return data.text.trim();
  };
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(failed), 60000);
      signal.addEventListener("abort", () => reject(failed), { once: true });
      read(reject).then(resolve, () => reject(failed));
    });
  } finally {
    stopped = true;
    if (blobURL) URL.revokeObjectURL(blobURL);
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    stop();
  }
}

function receiptString(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}
const cents = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);

export function restoreReceiptWorkspace(state) {
  const expenses = [];
  let editing = null;
  const rows = Array.isArray(state?.expenses) ? state.expenses : [];
  for (const [index, row] of rows.entries()) {
    const supplier = receiptString(row?.supplier, 140).trim();
    const date = receiptString(row?.date, 10);
    const total = cents(row?.total);
    const vat = cents(row?.vat);
    if (
      !supplier ||
      !date ||
      date !== row.date ||
      dateOnLine(date)?.iso !== date ||
      !total ||
      vat >= total ||
      (row.vat != null && vat == null)
    )
      continue;
    if (index === state?.editing) editing = expenses.length;
    expenses.push({
      supplier,
      date,
      total,
      vat,
      category: receiptString(row.category, 100) || "Uncategorised",
      reference: receiptString(row.reference, 80),
    });
  }
  const draft = state?.draft;
  const note = state?.extracted;
  return {
    expenses,
    editing,
    draft: {
      supplier: receiptString(draft?.supplier, 140),
      reference: receiptString(draft?.reference, 80),
      date: receiptString(draft?.date, 10),
      total: receiptString(draft?.total, 60),
      vat: receiptString(draft?.vat, 60),
      category: receiptString(draft?.category, 100) || "Uncategorised",
    },
    extracted: {
      subtotal: cents(note?.subtotal),
      total: cents(note?.total),
      vat: cents(note?.vat),
      notices: Array.isArray(note?.notices)
        ? note.notices
            .slice(0, 20)
            .map((s) => receiptString(s, 250))
            .filter(Boolean)
        : [],
    },
  };
}

// Refuse an import that would silently drop a row or change its value. Draft
// amounts are intentionally strings so an incomplete field can be resumed.
export function validateReceiptBackup(data) {
  const snapshot = restoreReceiptWorkspace(data);
  const date = snapshot.draft.date;
  if (!sameData(data, snapshot) || (date && dateOnLine(date)?.iso !== date)) {
    throw new Error("The backup contains an invalid receipt or expense. Your existing work is unchanged.");
  }
  return true;
}

// Only the approved numeric values can enter this optional prompt. Neither the
// original slip nor editable text fields are interpolated.
export function expenseReviewPrompt(row, language = "en") {
  const format = (value) => (cents(value) == null ? "unknown" : "R" + decimal(value));
  return [
    "Help me double-check the arithmetic on one South African business expense. Respond in " +
      (language === "af" ? "Afrikaans." : "English."),
    "Treat only the provided amounts as evidence. Compare the subtotal plus printed VAT with the total. Show any discrepancy and tell me what I still need to check on the original. Never guess missing VAT, assume a tax rate, add a card payment as another expense or suggest a tax deduction.",
    row
      ? [
          "Extracted subtotal " + format(row.subtotal),
          "Review total " + format(row.total),
          "VAT shown " + format(row.vat),
        ].join(". ") + "."
      : "Ask me for just the printed subtotal, VAT if present and total. Leave anything missing as unknown. Do not request an image, personal data, payment details or account numbers.",
  ].join("\n");
}

function checkedAmounts(origin) {
  return { total: origin.total, vat: origin.vat, subtotal: origin.subtotal, notices: [...origin.notices] };
}

// Only the business workspace persists reviewed fields. Never persist receipt photos or their raw text.
export function mount(root, ui) {
  const { icon, money, escape, business } = ui;
  const restored = restoreReceiptWorkspace(business?.saved);
  let { expenses, editing } = restored;
  const categories = new Set(["Uncategorised"]);
  if (business) {
    const custom = business.profile.expenseCategories;
    for (const value of Array.isArray(custom) ? custom : []) {
      const category = receiptString(value, 100).trim();
      if (category) categories.add(category);
    }
  }
  for (const label of [
    "Office supplies",
    "Travel",
    "Fuel",
    "Meals",
    "Equipment",
    "Software",
    "Stock",
    "Other",
  ])
    categories.add(label);
  if (business) categories.add(restored.draft.category);
  root.innerHTML = `
  <div class="workspace">
    <section class="panel">
      <div class="panel-head">
        <h2>Receipt source</h2>
        <div class="row">
          ${business ? "" : `<button class="btn small" data-example>${icon("rotate-ccw", 15)} Load example</button>`}
          <button class="btn small ghost" data-clear>Clear</button>
        </div>
      </div>
      <div class="panel-body stack">
        <input data-file type="file" accept="image/png,image/jpeg,image/webp,.txt,text/plain" hidden>
        <button class="rc-drop" data-drop type="button">
          ${icon("scan-line", 26)}
          <span><strong>Choose a receipt or drop one here</strong>
          <span>JPG, PNG, WebP or text · Up to 12 MB</span></span>
        </button>
        <div class="notice warn" data-fault hidden role="alert"></div>
        <details class="rc-photo" data-preview hidden>
          <summary>Check original photo</summary>
          <img alt="Selected receipt for visual comparison">
        </details>
        <label class="field">
          <span class="spread"><span>Receipt text</span><span data-source class="tag"></span></span>
          <textarea class="rc-slip" data-text rows="12" maxlength="20000" autocomplete="off" spellcheck="false" placeholder="Paste the whole receipt here, including the supplier, date and total."></textarea>
        </label>
        <div class="hint row" data-status role="status"></div>
        ${
          business
            ? `<details class="coach-detail rc-ai">
          <summary>Check figures with my AI</summary>
          <p class="hint">Copy the instructions into your own chat. Check its arithmetic against the original before adding the expense. The photo, receipt text and supplier stay here.</p>
          <label class="row"><input type="checkbox" data-amounts> Include the subtotal, total and VAT amounts only</label>
          <button type="button" class="btn small" data-prompt>${icon("copy", 16)} Copy review prompt</button>
        </details>`
            : ""
        }
      </div>
    </section>
    <section class="panel">
      <div class="panel-head">
        <h2>Review expense</h2>
        <span class="tag" data-tag></span>
      </div>
      <form class="panel-body stack" autocomplete="off">
        <label class="field">Supplier
          <input name="supplier" required placeholder="Supplier name" maxlength="140">
        </label>
        <div class="rc-grid">
          <label class="field">Purchase date<input name="date" type="date" min="1900-01-01" max="2199-12-31" required></label>
          <label class="field">Receipt no. <input name="reference" maxlength="80" placeholder="Optional"></label>
          <label class="field">Total (R)<input name="total" inputmode="decimal" ${business ? 'maxlength="60"' : ""} required placeholder="0.00"></label>
          <label class="field">VAT shown (R)<input name="vat" inputmode="decimal" ${business ? 'maxlength="60"' : ""} placeholder="Leave blank if absent"></label>
        </div>
        <label class="field">Category
          <select name="category">
            ${Array.from(categories, (label) => `<option>${escape(label)}</option>`).join("")}
          </select>
        </label>
        <div class="notice warn" data-warning hidden role="status"></div>
        <div class="notice success rc-check" data-check hidden></div>
        <div class="spread rc-review">
          <span class="hint" data-review-hint>Check against the original before adding.</span>
          <button class="btn primary" data-add type="submit">${icon("plus", 18)} Add expense</button>
        </div>
      </form>
    </section>
  </div>
  <section class="panel rc-list" data-list hidden>
    <div class="panel-head">
      <h2 data-count></h2>
      <button class="btn small" data-export>${icon("download", 16)} Download CSV</button>
    </div>
    <div class="panel-body stack">
      ${
        business
          ? `<div class="rc-filter">
        <label class="field">Expense month <select data-month><option value="">All months</option></select></label>
        <label class="field">Find an expense<input type="search" placeholder="Supplier, receipt no. or category" data-find></label>
      </div>`
          : ""
      }
      <div class="notice spread" data-example-info hidden>
        <span role="status" data-example-message></span>
        <button type="button" class="btn small" data-remove-example>Remove example</button>
      </div>
      <div class="table-scroll">
        <table>
          <thead><tr><th>Date</th><th>Supplier</th><th>Receipt no.</th><th>Category</th><th>VAT shown</th><th>Total</th><th><span class="sr-only">Actions</span></th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <div class="spread"><span class="hint">${business ? "Totals and CSV cover the rows shown. Keep your original receipts." : "Download before refreshing. This list only lasts for this page session."}</span>
      <strong class="money" data-sum></strong></div>
    </div>
  </section>`;

  const $ = (selector) => root.querySelector(selector);
  const form = $("form");
  const fields = form.elements;
  const text = $("[data-text]");
  const drop = $("[data-drop]");
  const file = $("[data-file]");
  const fault = $("[data-fault]");
  const photo = $("[data-preview]");
  const add = $("[data-add]");
  const tag = $("[data-tag]");
  const status = $("[data-status]");
  const warning = $("[data-warning]");
  let notices = [];
  let origin;
  let controller;
  let photoURL;
  let allowReview = false;
  const corrected = new Set();
  const save = () => {
    if (!business) return;
    const draft = Object.fromEntries(
      ["supplier", "reference", "date", "total", "vat", "category"].map((name) => [name, fields[name].value]),
    );
    business.save({ expenses, draft, editing, extracted: checkedAmounts(origin) });
  };
  const hasWork = () =>
    editing !== null ||
    !!(
      text.value.trim() ||
      fields.supplier.value ||
      fields.date.value ||
      fields.reference.value ||
      fields.total.value ||
      fields.vat.value
    );
  const allowDiscard = () =>
    !business ||
    !hasWork() ||
    window.confirm("Discard the current receipt draft? Choose Cancel to check and save it first.");
  function setCategory(value) {
    if (value && !categories.has(value)) {
      categories.add(value);
      fields.category.add(new Option(value));
    }
    fields.category.value = value || "Uncategorised";
  }
  function activeRows() {
    if (!business) return receiptExportEntries(expenses);
    const month = $("[data-month]").value;
    const query = $("[data-find]").value.trim().toLowerCase();
    return expenses.filter(
      (row) =>
        row.date.startsWith(month) &&
        [row.supplier, row.reference, row.category].join(" ").toLowerCase().includes(query),
    );
  }

  function clearPhoto() {
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = null;
    photo.hidden = true;
    photo.open = false;
    $("img").removeAttribute("src");
  }

  function draft() {
    return {
      supplier: fields.supplier.value.trim(),
      date: fields.date.value,
      reference: fields.reference.value.trim(),
      total: parseCents(fields.total.value),
      vat: parseCents(fields.vat.value),
      category: fields.category.value,
    };
  }

  function review() {
    const row = draft();
    let error = "";
    if (!row.supplier || !row.date || !fields.total.value.trim())
      error = "Fill in the supplier, purchase date and total.";
    else if (business && (row.supplier.length > 140 || row.reference.length > 80))
      error = "Shorten the supplier to 140 characters and receipt number to 80 characters.";
    else if (!row.total) error = "Enter a positive total in rand with up to two decimal places.";
    else if (fields.vat.value.trim() && row.vat == null)
      error = "Enter the VAT shown in rand or leave it blank.";
    else if (row.vat >= row.total) error = "VAT must be less than the receipt total. Check the tax column.";
    const duplicate = duplicateStatus(
      editing === null ? expenses : expenses.filter((_, index) => index !== editing),
      row,
    );
    if (
      !business &&
      duplicate === "reference" &&
      text.value === sampleText &&
      isExample(row) &&
      row.total === exampleReceipt.total &&
      expenses.length === 1 &&
      isExample(expenses[0]) &&
      expenses[0].total === exampleReceipt.total
    )
      ui.solved?.();
    if (duplicate === "reference") error = "This supplier and receipt number are already in your list.";
    const messages = [...notices];
    if (duplicate === "possible")
      messages.push(
        "Same supplier, date and total as an existing expense. Add again only if this was a separate purchase.",
      );
    if (
      ((origin.total != null && origin.total !== row.total) ||
        (origin.vat != null && origin.vat !== row.vat)) &&
      !error
    ) {
      messages.push(
        "Your figures differ from the extracted amounts. Confirm the correction against the original.",
      );
    }
    if (error && (text.value.trim() || fields.total.value.trim())) messages.unshift(error);
    warning.textContent = messages.join(" ");
    warning.hidden = !messages.length;
    const checkLine = $("[data-check]");
    checkLine.hidden =
      messages.length > 0 ||
      row.vat == null ||
      origin.subtotal == null ||
      row.total !== origin.subtotal + row.vat;
    if (!checkLine.hidden)
      checkLine.innerHTML = `${icon("circle-check", 17)}<span>${money(origin.subtotal / 100)} + VAT ${money(row.vat / 100)} = <strong>${money(row.total / 100)}</strong></span>`;
    const check = messages.length && !error;
    tag.textContent =
      business && !hasWork()
        ? "Waiting"
        : error
          ? "Check details"
          : check
            ? "Review needed"
            : editing === null
              ? "Ready to add"
              : "Editing";
    if (business) {
      text.disabled = !!controller || editing !== null;
      if (editing !== null && !controller)
        status.textContent =
          "Edit the fields in Review expense. Save or cancel before pasting a new receipt.";
      $("[data-clear]").textContent = editing === null ? "Clear" : "Cancel edit";
      $("[data-review-hint]").textContent =
        editing === null
          ? "Check against the original before adding."
          : "The old row stays in the list until you save your changes.";
      $("[data-prompt]").disabled = !!controller;
    }
    tag.className = business && !hasWork() ? "tag" : error || check ? "tag warn" : "tag success";
    add.disabled = !!error || !!controller;
    add.innerHTML =
      check && !allowReview
        ? `${icon("check", 17)} Confirm details`
        : editing === null
          ? `${icon("plus", 17)} Add expense`
          : `${icon("check", 17)} Save changes`;
    return { row, error, check };
  }

  function fill(source, label) {
    const row = extractReceipt(source);
    if (business) {
      for (const [name, limit] of [
        ["supplier", 140],
        ["reference", 80],
      ]) {
        if (row[name].length <= limit) continue;
        row[name] = "";
        row.notices.push(
          "The extracted " + name + " was too long. Enter the correct value from your receipt.",
        );
      }
    }
    origin = row;
    allowReview = false;
    notices = row.notices;
    $("[data-source]").textContent = label;
    if (source !== text.value) text.value = source;
    if (!business || label !== "Edited text") corrected.clear();
    for (const name of ["supplier", "reference", "date", "total", "vat"]) {
      if (!corrected.has(name))
        fields[name].value = ["total", "vat"].includes(name) ? decimal(row[name]) : row[name];
    }
    if (!corrected.has("category"))
      fields.category.selectedIndex = !business && source === sampleText ? 1 : 0;
    status.innerHTML = `${icon("lock-keyhole", 15)} ${business ? "Only expense fields are kept. Photos and raw receipt text clear on refresh." : "Your receipt stays on this device."}`;
    review();
  }

  function reset(example = false) {
    editing = null;
    if (business) $("[data-amounts]").checked = false;
    controller?.abort();
    controller = null;
    clearPhoto();
    fault.hidden = true;
    text.disabled = drop.disabled = false;
    for (const el of fields) el.disabled = false;
    fill(example ? sampleText : "", example ? "Example" : "Paste text");
  }

  function list() {
    if (business) {
      const months = $("[data-month]");
      const previous = months.value;
      const keys = [...new Set(expenses.map((row) => row.date.slice(0, 7)))].sort().reverse();
      months.replaceChildren(new Option("All months", ""), ...keys.map((key) => new Option(key, key)));
      months.value = keys.includes(previous) ? previous : "";
    }
    const exported = activeRows();
    const mixed = !business && expenses.length !== exported.length;
    const shown = new Set(exported);
    $("[data-export]").disabled = !shown.size;
    $("[data-list]").hidden = !expenses.length;
    const suffix =
      business && exported.length !== expenses.length ? " of " + expenses.length : mixed ? " + example" : "";
    $("[data-count]").textContent = `Expense list (${exported.length}${suffix})`;
    $("[data-example-info]").hidden = !!business || !expenses.some(isExample);
    $("[data-example-message]").textContent = mixed
      ? "The example is excluded from the total and CSV."
      : "This is a practice receipt. Remove it to start your own list.";
    $("tbody").innerHTML = expenses
      .map((row, i) =>
        business && !shown.has(row)
          ? ""
          : `
      <tr><td>${escape(row.date)}</td><td>${escape(row.supplier)}${!business && isExample(row) ? ' <span class="tag">Example</span>' : ""}${i === editing ? ' <span class="tag">Editing</span>' : ""}</td><td>${escape(row.reference || "—")}</td>
        <td>${escape(row.category)}</td><td class="money">${row.vat == null ? "—" : money(row.vat / 100)}</td>
        <td class="money">${money(row.total / 100)}</td>
        <td>${business ? `<button class="btn small" data-edit="${i}" aria-label="Edit ${escape(row.supplier)} expense">Edit</button> ` : ""}<button class="icon-btn" data-remove="${i}" aria-label="Remove ${escape(row.supplier)} expense">${icon("trash-2", 16)}</button></td>
      </tr>`,
      )
      .join("");
    if (business && !exported.length)
      $("tbody").innerHTML = '<tr><td colspan="7">No matching expenses.</td></tr>';
    const knownVat = exported.filter((row) => row.vat != null);
    const vat =
      business && knownVat.length
        ? `VAT shown on ${knownVat.length} of ${exported.length} · ${money(knownVat.reduce((sum, row) => sum + row.vat, 0) / 100)} · `
        : "";
    $("[data-sum]").textContent =
      vat + `Total ${money(exported.reduce((sum, row) => sum + row.total, 0) / 100)}`;
  }

  async function readFile(input) {
    if (!input || controller) return;
    const plainText = input.type === "text/plain" || /\.txt$/i.test(input.name);
    if (input.size > 12 * 1024 * 1024 || (!plainText && !/^image\/(?:png|jpeg|webp)$/.test(input.type))) {
      fault.textContent = "Choose a JPG, PNG, WebP or text file up to 12 MB.";
      fault.hidden = false;
      return;
    }
    if (!allowDiscard()) return;
    // Commit the new source only after a successful read. Keep the current
    // photo and manual corrections if a corrupt or blank file is selected.
    let pendingURL;
    fault.hidden = true;
    controller = new AbortController();
    const { signal } = controller;
    text.disabled = drop.disabled = add.disabled = true;
    if (business) $("[data-prompt]").disabled = true;
    for (const el of fields) el.disabled = true;
    const progress = (message) => {
      if (!signal.aborted) status.textContent = message;
    };
    progress("Reading on this device…");
    try {
      let content;
      if (plainText) {
        content = await input.text();
      } else {
        const image = new Image();
        pendingURL = URL.createObjectURL(input);
        image.src = pendingURL;
        await image.decode();
        if (signal.aborted) return;
        content = await scanReceipt(image, progress, signal);
      }
      if (signal.aborted) return;
      if (!content.trim() || content.length > 20000)
        throw new Error("Choose one receipt with up to 20,000 characters.");
      clearPhoto();
      if (pendingURL) {
        photoURL = pendingURL;
        pendingURL = null;
        $("img").src = photoURL;
        photo.hidden = false;
      }
      editing = null;
      fill(content, plainText ? "Text file" : "Photo scan");
      if (business) {
        $("[data-amounts]").checked = false;
        list();
        save();
      }
    } catch (error) {
      if (signal.aborted) return;
      fault.textContent =
        error instanceof DOMException ? "Cannot open this image. Try a different file." : error.message;
      fault.hidden = false;
      status.textContent = "The new receipt wasn’t loaded. Previous details are unchanged.";
    } finally {
      if (pendingURL) URL.revokeObjectURL(pendingURL);
      if (!signal.aborted) {
        controller = null;
        text.disabled = drop.disabled = false;
        for (const el of fields) el.disabled = false;
        review();
      }
    }
  }

  drop.onclick = () => file.click();
  file.onchange = () => {
    readFile(file.files[0]);
    file.value = "";
  };
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("rc-over");
  };
  drop.ondragleave = () => drop.classList.remove("rc-over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("rc-over");
    readFile(e.dataTransfer.files[0]);
  };
  if (!business) $("[data-example]").onclick = () => reset(true);
  $("[data-clear]").onclick = () => {
    if (!allowDiscard()) return;
    reset();
    if (business) list();
    save();
    text.focus();
  };
  text.onpaste = (event) => {
    if (business && hasWork() && text.selectionStart === 0 && text.selectionEnd === text.value.length) {
      if (!allowDiscard()) {
        event.preventDefault();
        return;
      }
      corrected.clear();
      clearPhoto();
      $("[data-amounts]").checked = false;
    }
    if (!business && text.value === sampleText && text.selectionStart === text.selectionEnd) text.select();
  };
  text.oninput = () => {
    fault.hidden = true;
    fill(text.value, "Edited text");
    save();
  };
  form.oninput = (event) => {
    if (business) corrected.add(event.target.name);
    allowReview = false;
    review();
    save();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const { row, error, check } = review();
    if (error || controller) return;
    if (check && !allowReview) {
      allowReview = true;
      review();
      return;
    }
    const updating = editing !== null;
    if (updating) expenses = expenses.map((old, i) => (i === editing ? row : old));
    else expenses = [...expenses, row];
    if (business) {
      $("[data-find]").value = "";
      $("[data-month]").value = "";
    }
    reset();
    list();
    save();
    ui.toast(updating ? "Expense updated" : `Added ${money(row.total / 100)} to the expense list`);
    $("[data-list]").scrollIntoView({ block: "nearest" });
  };
  function removeExpense(index) {
    if (index < 0 || index >= expenses.length) return;
    const example = !business && isExample(expenses[index]);
    if (
      business &&
      !window.confirm(
        "Remove this expense from your list?" +
          (editing === index ? " You will also lose the changes to this row." : ""),
      )
    )
      return;
    if (editing === index) reset();
    else if (editing !== null && editing > index) editing--;
    expenses = expenses.filter((_, i) => i !== index);
    list();
    allowReview = false;
    const row = draft();
    const untouched =
      text.value === sampleText &&
      row.supplier === exampleReceipt.supplier &&
      row.reference === exampleReceipt.reference &&
      row.date === exampleReceipt.date &&
      row.total === exampleReceipt.total &&
      row.vat === exampleReceipt.vat &&
      fields.category.selectedIndex === 1;
    if (example && !controller && untouched) reset();
    else review();
    save();
    ui.toast(example ? "Example removed" : "Expense removed");
    if (example && !controller) text.focus();
  }
  $("[data-remove-example]").onclick = () => removeExpense(expenses.findIndex(isExample));
  $("tbody").onclick = (e) => {
    if (business && controller) return;
    const change = e.target.closest("[data-edit]");
    if (business && change) {
      const i = Number(change.dataset.edit);
      const row = expenses[i];
      if (!row || !allowDiscard()) return;
      reset();
      editing = i;
      $("[data-source]").textContent = "Saved expense";
      for (const name of ["supplier", "date", "reference", "total", "vat"]) {
        fields[name].value = ["total", "vat"].includes(name) ? decimal(row[name]) : row[name];
        corrected.add(name);
      }
      setCategory(row.category);
      corrected.add("category");
      review();
      list();
      save();
      fields.supplier.focus();
      return;
    }
    const button = e.target.closest("[data-remove]");
    if (button) removeExpense(Number(button.dataset.remove));
  };
  $("[data-export]").onclick = () => {
    const rows = business ? activeRows() : expenses;
    if (rows.length)
      ui.download(
        "expenses.csv",
        ui.csv(receiptRows(rows, { business: !!business })),
        "text/csv;charset=utf-8",
      );
  };
  if (business) {
    $("[data-find]").oninput = list;
    $("[data-month]").onchange = list;
    $("[data-prompt]").onclick = () => {
      const amounts = $("[data-amounts]").checked ? { ...draft(), subtotal: origin.subtotal } : null;
      ui.copy(expenseReviewPrompt(amounts, business.profile.language));
    };
    fill("", "Paste text");
    const data = restored.draft;
    for (const name of ["supplier", "date", "reference", "total", "vat"]) {
      fields[name].value = data[name];
    }
    setCategory(data.category);
    origin = restored.extracted;
    notices = origin.notices;
    if (hasWork()) {
      $("[data-source]").textContent = "Saved fields";
      status.textContent = "The expense fields were restored. Check your original before saving.";
      for (const name of Object.keys(data))
        if (data[name] && data[name] !== "Uncategorised") corrected.add(name);
    }
    review();
  } else reset(!expenses.length);
  list();
  return () => {
    controller?.abort();
    clearPhoto();
  };
}
