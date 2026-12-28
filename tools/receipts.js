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

export function receiptRows(entries) {
  return [
    ["Date", "Supplier", "Receipt reference", "Category", "Total (ZAR)", "VAT shown (ZAR)"],
    ...receiptExportEntries(entries).map((row) => [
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

// Keep reviewed rows available when switching tools, but never write photos or rows to storage.
export function mount(root, ui) {
  const expenses = [];
  const { icon, money, escape } = ui;
  root.innerHTML = `
  <div class="workspace">
    <section class="panel">
      <div class="panel-head">
        <h2>Receipt source</h2>
        <div class="row">
          <button class="btn small" data-example>${icon("rotate-ccw", 15)} Load example</button>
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
          <label class="field">Total (R)<input name="total" inputmode="decimal" required placeholder="0.00"></label>
          <label class="field">VAT shown (R)<input name="vat" inputmode="decimal" placeholder="Leave blank if absent"></label>
        </div>
        <label class="field">Category
          <select name="category">
            <option>Uncategorised</option><option>Office supplies</option><option>Travel</option><option>Fuel</option>
            <option>Meals</option><option>Equipment</option><option>Software</option><option>Stock</option><option>Other</option>
          </select>
        </label>
        <div class="notice warn" data-warning hidden role="status"></div>
        <div class="notice success rc-check" data-check hidden></div>
        <div class="spread rc-review">
          <span class="hint">Check against the original before adding.</span>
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
      <div class="spread"><span class="hint">Download before refreshing. This list only lasts for this page session.</span>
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
    else if (!row.total) error = "Enter a positive total in rand with up to two decimal places.";
    else if (fields.vat.value.trim() && row.vat == null)
      error = "Enter the VAT shown in rand or leave it blank.";
    else if (row.vat >= row.total) error = "VAT must be less than the receipt total. Check the tax column.";
    const duplicate = duplicateStatus(expenses, row);
    if (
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
    tag.textContent = error ? "Check details" : check ? "Review needed" : "Ready to add";
    tag.className = error || check ? "tag warn" : "tag success";
    add.disabled = !!error || !!controller;
    add.innerHTML =
      check && !allowReview ? `${icon("check", 17)} Confirm details` : `${icon("plus", 17)} Add expense`;
    return { row, error, check };
  }

  function fill(source, label) {
    const row = extractReceipt(source);
    origin = row;
    allowReview = false;
    notices = row.notices;
    $("[data-source]").textContent = label;
    if (source !== text.value) text.value = source;
    fields.supplier.value = row.supplier;
    fields.reference.value = row.reference;
    fields.date.value = row.date;
    fields.total.value = decimal(row.total);
    fields.vat.value = decimal(row.vat);
    fields.category.selectedIndex = source === sampleText ? 1 : 0;
    status.innerHTML = `${icon("lock-keyhole", 15)} Your receipt stays on this device.`;
    review();
  }

  function reset(example = false) {
    controller?.abort();
    controller = null;
    clearPhoto();
    fault.hidden = true;
    text.disabled = drop.disabled = false;
    for (const el of fields) el.disabled = false;
    fill(example ? sampleText : "", example ? "Example" : "Paste text");
  }

  function list() {
    const exported = receiptExportEntries(expenses);
    const mixed = expenses.length !== exported.length;
    $("[data-list]").hidden = !expenses.length;
    $("[data-count]").textContent = `Expense list (${exported.length}${mixed ? " + example" : ""})`;
    $("[data-example-info]").hidden = !expenses.some(isExample);
    $("[data-example-message]").textContent = mixed
      ? "The example is excluded from the total and CSV."
      : "This is a practice receipt. Remove it to start your own list.";
    $("tbody").innerHTML = expenses
      .map(
        (row, i) => `
      <tr><td>${escape(row.date)}</td><td>${escape(row.supplier)}${isExample(row) ? ' <span class="tag">Example</span>' : ""}</td><td>${escape(row.reference || "—")}</td>
        <td>${escape(row.category)}</td><td class="money">${row.vat == null ? "—" : money(row.vat / 100)}</td>
        <td class="money">${money(row.total / 100)}</td>
        <td><button class="icon-btn" data-remove="${i}" aria-label="Remove ${escape(row.supplier)} expense">${icon("trash-2", 16)}</button></td>
      </tr>`,
      )
      .join("");
    $("[data-sum]").textContent = `Total ${money(exported.reduce((sum, row) => sum + row.total, 0) / 100)}`;
  }

  async function readFile(input) {
    if (!input || controller) return;
    const plainText = input.type === "text/plain" || /\.txt$/i.test(input.name);
    if (input.size > 12 * 1024 * 1024 || (!plainText && !/^image\/(?:png|jpeg|webp)$/.test(input.type))) {
      fault.textContent = "Choose a JPG, PNG, WebP or text file up to 12 MB.";
      fault.hidden = false;
      return;
    }
    // Commit the new source only after a successful read. Keep the current
    // photo and manual corrections if a corrupt or blank file is selected.
    let pendingURL;
    fault.hidden = true;
    controller = new AbortController();
    const { signal } = controller;
    text.disabled = drop.disabled = add.disabled = true;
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
      fill(content, plainText ? "Text file" : "Photo scan");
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
  $("[data-example]").onclick = () => reset(true);
  $("[data-clear]").onclick = () => {
    reset();
    text.focus();
  };
  text.onpaste = () => {
    if (text.value === sampleText && text.selectionStart === text.selectionEnd) text.select();
  };
  text.oninput = () => {
    fault.hidden = true;
    fill(text.value, "Edited text");
  };
  form.oninput = () => {
    allowReview = false;
    review();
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
    expenses.push(row);
    list();
    reset();
    ui.toast(`Added ${money(row.total / 100)} to the expense list`);
    $("[data-list]").scrollIntoView({ block: "nearest" });
  };
  function removeExpense(index) {
    if (index < 0 || index >= expenses.length) return;
    const example = isExample(expenses[index]);
    expenses.splice(index, 1);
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
    ui.toast(example ? "Example removed" : "Expense removed");
    if (example && !controller) text.focus();
  }
  $("[data-remove-example]").onclick = () => removeExpense(expenses.findIndex(isExample));
  $("tbody").onclick = (e) => {
    const button = e.target.closest("[data-remove]");
    if (button) removeExpense(Number(button.dataset.remove));
  };
  $("[data-export]").onclick = () =>
    ui.download("expenses.csv", ui.csv(receiptRows(expenses)), "text/csv;charset=utf-8");
  list();
  reset(!expenses.length);
  return () => {
    controller?.abort();
    clearPhoto();
  };
}
