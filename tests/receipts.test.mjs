import test from "node:test";
import assert from "node:assert/strict";
import { csv, parseCSV } from "../shared.js";
import {
  duplicateStatus,
  extractReceipt,
  restoreReceiptWorkspace,
  validateReceiptBackup,
  expenseReviewPrompt,
  parseCents,
  receiptExportEntries,
  receiptRows,
  sampleText,
} from "../tools/receipts.js";

test("sample extracts the printed total once and ignores card payment", () => {
  assert.deepEqual(extractReceipt(sampleText), {
    supplier: "KLOOF PAPER CO.",
    reference: "KP-0842",
    date: "2026-11-18",
    subtotal: 40000,
    total: 46000,
    vat: 6000,
    notices: [],
  });
});

test("ZAR amounts preserve cents and decimal commas without accepting ambiguous groupings", () => {
  for (const text of ["R1,234.56", "ZAR 1 234,56", "1234.56", "1.234,56", "R1\u00a0234.56"]) {
    assert.equal(parseCents(text), 123456, text);
  }
  assert.equal(parseCents("0,9"), 90);
  assert.equal(parseCents("0.00"), 0);
  for (const text of [
    "-20.00",
    "$12",
    "39.999",
    "12.50.1",
    "",
    "12x3",
    "1,200,40",
    "999999999999999999999.99",
  ]) {
    assert.equal(parseCents(text), null, text);
  }
});

test("cash tendered, VAT registration, total item count and change do not become expense amounts", () => {
  const receipt = extractReceipt(
    "TAX INVOICE\nSupplier: Peninsula Bakery\nVAT No. 4900000000\nDate 24 Dec 2026\nReceipt #A-031\nTotal items 12\nTotal R123,40\nCash R200.00\nChange R76.60",
  );
  assert.equal(receipt.supplier, "Peninsula Bakery");
  assert.equal(receipt.reference, "A-031");
  assert.equal(receipt.date, "2026-12-24");
  assert.equal(receipt.total, 12340);
  assert.equal(receipt.vat, null);
  assert.deepEqual(receipt.notices, []);
});

test("flag ambiguous dates and conflicting printed totals, leave impossible dates empty", () => {
  const row = extractReceipt(
    "North Supplies\n02/03/26\nSubtotal R200.00\nVAT 15% R30.00\nTotal R231.00\nAmount paid R200.00",
  );
  assert.equal(row.date, "2026-03-02");
  assert.equal(row.notices.length, 3);
  assert.equal(extractReceipt("31/02/26\nTOTAL R20.00").date, "");
  assert.equal(extractReceipt("Due 2026-12-11\nDate 2026-11-25").date, "2026-11-25");
});

test("unlabelled amounts, negative values and other currencies stay out of the rand total", () => {
  for (const text of [
    "Milk 10.00\nCash R20.00",
    "TOTAL -R100.00",
    "Total -R 45.00",
    "TOTAL - 50.00",
    "TOTAL USD 19.00",
    "VAT 15%\nSubtotal 46.00",
  ]) {
    assert.equal(extractReceipt(text).total, null, text);
  }
  assert.equal(extractReceipt("VAT 15%\nTOTAL R46.00").vat, null);
  assert.equal(extractReceipt("VAT R0.00\nTOTAL R46.00").vat, 0);
  assert.equal(extractReceipt("15% VAT 25.00").vat, 2500);
});

test("total inclusive of VAT, tax and net amount remain distinct on a business receipt", () => {
  const input =
    "KAROO OFFICE SUPPLIES\nTax invoice #A10553\n23/12/2026 13:24\nNET TOTAL R1,000.00\nVAT 15% R150.00\nTOTAL INCL VAT R1,150.00\nCARD R1,150.00";
  const row = extractReceipt(input);
  assert.equal(row.total, 115000);
  assert.equal(row.vat, 15000);
  assert.deepEqual(row.notices, []);
  assert.equal(extractReceipt("TOTAL INCL. VAT R115.00").vat, null);
  assert.equal(extractReceipt("TOTAL VAT R15.00\nTOTAL R115.00").vat, 1500);
  assert.equal(extractReceipt("TOTAL 10% DISCOUNT R5.00\nAmount due R45.00").total, 4500);
  assert.match(extractReceipt("NET TOTAL R100.00").notices[0], /net total/);
});

test("VAT summary columns are never silently treated as a single VAT amount", () => {
  const row = extractReceipt("TOTAL R115.00\n15.00% VAT 100.00 15.00 115.00");
  assert.equal(row.total, 11500);
  assert.equal(row.vat, null);
  assert.match(row.notices[0], /VAT column/);
  assert.equal(extractReceipt("VAT @ 15,00% R30,00\nTOTAL R230.00").vat, 3000);
});

test("Afrikaans labels and dates, missing references and broken currency text", () => {
  const row = extractReceipt("Slip No. 5\nKAAPSE BAKKERY\n24 Desember 2026\nBTW 15% R20,87\nTOTAAL R160,00");
  assert.equal(row.supplier, "KAAPSE BAKKERY");
  assert.equal(row.date, "2026-12-24");
  assert.equal(row.reference, "5");
  assert.equal(row.total, 16000);
  assert.equal(row.vat, 2087);
  assert.equal(extractReceipt("TAX INVOICE 24/12/2026").reference, "");
  assert.equal(extractReceipt("TOTAL R1 234, 50").total, null);
  for (const currency of ["NAD", "ZMW", "MZN", "¥", "₹"]) {
    const other = extractReceipt("TOTAL " + currency + " 115.00\nVAT 15.00");
    assert.equal(other.total, null);
    assert.equal(other.vat, null);
    assert.match(other.notices.join(" "), /currency/);
  }
});

test("same reference is blocked per supplier, missing reference calls for manual review", () => {
  const row = extractReceipt(sampleText);
  assert.equal(
    duplicateStatus([row], { ...row, supplier: "Kloof Paper Co", reference: "kp 0842", total: 40000 }),
    "reference",
  );
  assert.equal(duplicateStatus([row], { ...row, reference: "" }), "possible");
  assert.equal(duplicateStatus([{ ...row, reference: "" }], row), "possible");
  assert.equal(duplicateStatus([row], { ...row, reference: "KP-0843" }), "");
  assert.equal(duplicateStatus([row], { ...row, supplier: "Second store" }), "");
});

test("the practice receipt alone remains downloadable and triggers the duplicate check", () => {
  const example = { ...extractReceipt(sampleText), category: "Office supplies" };
  assert.equal(duplicateStatus([example], extractReceipt(sampleText)), "reference");
  assert.deepEqual(receiptRows([example])[1], [
    "2026-11-18",
    "KLOOF PAPER CO.",
    "KP-0842",
    "Office supplies",
    "460.00",
    "60.00",
  ]);
  assert.equal(receiptRows([]).length, 1);
});

test("the total and CSV skip the example in either order without deleting any reviewed rows", () => {
  const example = { ...extractReceipt(sampleText), category: "Office supplies" };
  const actual = { ...example, supplier: "Cape Foods", reference: "83746", total: 23000, vat: 3000 };
  for (const entries of [
    [example, actual],
    [actual, example],
  ]) {
    assert.deepEqual(receiptExportEntries(entries), [actual]);
    assert.deepEqual(receiptRows(entries), receiptRows([actual]));
    assert.equal(entries.length, 2);
  }
});

test("match the practice invoice by supplier, number and date, never by a common price", () => {
  const seed = { ...extractReceipt(sampleText), category: "Travel" };
  const edited = { ...seed, supplier: "Kloof Paper Co", reference: "kp 0842", total: 45900 };
  const real = [
    { ...seed, supplier: "Another store" },
    { ...seed, reference: "KP-0843" },
    { ...seed, reference: "" },
    { ...seed, date: "2026-11-19" },
  ];
  assert.deepEqual(receiptExportEntries([edited, ...real]), real);
  assert.deepEqual(receiptRows([edited, ...real]), receiptRows(real));
});

test("CSV protects spreadsheet text, separates zero from absent VAT and retains receipt references", () => {
  const row = { ...extractReceipt(sampleText), supplier: "=SUM(9,9)", category: "Office supplies" };
  const rows = parseCSV(csv(receiptRows([row, { ...row, vat: null }, { ...row, vat: 0 }])));
  assert.deepEqual(rows[1], ["2026-11-18", "'=SUM(9,9)", "KP-0842", "Office supplies", "460.00", "60.00"]);
  assert.equal(rows[2].at(-1), "");
  assert.equal(rows[3].at(-1), "0.00");
});

test("business export keeps every reviewed expense, including an invoice resembling the example", () => {
  const seed = { ...extractReceipt(sampleText), category: "Stock" };
  const real = { ...seed, supplier: "Cape Foods", reference: "RC-2671", category: "Supplies" };
  const entries = [seed, real];
  assert.deepEqual(
    receiptRows(entries)
      .slice(1)
      .map((row) => row[2]),
    ["RC-2671"],
  );
  assert.deepEqual(
    receiptRows(entries, { business: true })
      .slice(1)
      .map((row) => row[2]),
    ["KP-0842", "RC-2671"],
  );
});

test("empty receipt workspace starts with no data and restores only ledger and editable fields", () => {
  const empty = restoreReceiptWorkspace(null);
  assert.deepEqual(empty.expenses, []);
  assert.equal(empty.editing, null);
  assert.equal(empty.draft.supplier, "");
  assert.equal(empty.draft.total, "");
  const row = {
    supplier: "Cape Foods",
    reference: "RC-2671",
    date: "2026-07-11",
    total: 1230,
    vat: 0,
    category: "Supplies",
  };
  const draft = { ...row, total: "12,3", vat: "" };
  const privateFields = {
    photo: "data:image/png;base64,not-public",
    receiptText: "Account details",
    url: "blob:private",
  };
  const extracted = { subtotal: 1230, vat: null, total: 1230, notices: ["Check the date."] };
  const saved = restoreReceiptWorkspace({
    ...privateFields,
    editing: 0,
    expenses: [{ ...row, ...privateFields }],
    draft: { ...draft, ...privateFields },
    extracted: { ...extracted, ...privateFields },
  });
  assert.deepEqual(saved, { editing: 0, expenses: [row], draft, extracted });
  assert.deepEqual(restoreReceiptWorkspace(JSON.parse(JSON.stringify(saved))), saved);
  assert.doesNotMatch(JSON.stringify(saved), /data:image|Account details|blob:/);
});

test("broken receipt rows cannot affect totals or shift the edit to another invoice", () => {
  const row = {
    supplier: "Sea Supplies",
    reference: "AA-1491",
    date: "2026-02-28",
    total: 35000,
    vat: null,
    category: "Stock",
  };
  const expenses = [
    null,
    {},
    { ...row, vat: row.total },
    { ...row, total: -300 },
    { ...row, date: "2026-02-29" },
    { ...row, total: 0.123 },
    { ...row, vat: "unavailable" },
    row,
  ];
  const saved = restoreReceiptWorkspace({ expenses, editing: expenses.length - 1 });
  assert.deepEqual(saved.expenses, [row]);
  assert.equal(saved.editing, 0);
  assert.equal(restoreReceiptWorkspace({ expenses, editing: 2 }).editing, null);
  assert.deepEqual(restoreReceiptWorkspace({ expenses: { bad: true } }).expenses, []);
});

test("review prompt asks for printed amounts only and never includes receipt identifiers", () => {
  const plain = expenseReviewPrompt(null, "en");
  assert.match(plain, /Do not request an image/);
  assert.doesNotMatch(plain, /R\d/);
  const prompt = expenseReviewPrompt(
    {
      supplier: "Cape Foods",
      reference: "RC-2671",
      category: "Supplies",
      subtotal: 10000,
      total: 11504,
      vat: 1500,
      photo: "blob:secret",
    },
    "af",
  );
  assert.match(prompt, /Afrikaans/);
  assert.match(prompt, /Never guess missing VAT/);
  assert.match(prompt, /R100\.00.*R115\.04.*R15\.00/);
  assert.doesNotMatch(prompt, /Cape Foods|RC-2671|Supplies|blob:/);
  const unknown = expenseReviewPrompt({ subtotal: "untrusted", total: -2, vat: null });
  assert.doesNotMatch(unknown, /untrusted|-2/);
  assert.match(unknown, /VAT shown unknown/);
});

test("receipt backup preserves a half-entered correction and rejects silent ledger loss", () => {
  const empty = restoreReceiptWorkspace(null);
  assert.equal(validateReceiptBackup(empty), true);
  const row = {
    supplier: "North Metals",
    date: "2026-03-21",
    reference: "XY-745",
    total: 34500,
    vat: 4500,
    category: "Supplies",
  };
  const saved = {
    draft: { ...row, total: "34,", vat: "45.00" },
    expenses: [row],
    extracted: { notices: ["Check the date."], total: 34500, vat: 4500, subtotal: 30000 },
    editing: 0,
  };
  const copy = JSON.parse(JSON.stringify(saved));
  assert.equal(validateReceiptBackup(copy), true);
  assert.deepEqual(restoreReceiptWorkspace(copy), saved);
  assert.deepEqual(copy, saved);
  for (const bad of [
    null,
    { expenses: [null], draft: {} },
    { ...saved, expenses: [null] },
    { ...saved, editing: 1 },
    { ...saved, expenses: [{ ...row, total: 345.23 }] },
    { ...saved, expenses: [{ ...row, vat: 34500 }] },
    { ...saved, expenses: [{ ...row, date: "2026-02-30" }] },
    { ...saved, draft: { ...saved.draft, total: 3 } },
    { ...saved, draft: { ...saved.draft, date: "2026-02-31" } },
    { ...saved, draft: { ...saved.draft, photo: "data:image/..." } },
    { ...saved, extracted: { ...saved.extracted, notices: [null] } },
    { ...saved, receiptText: "private receipt" },
  ])
    assert.throws(() => validateReceiptBackup(bad), /invalid receipt/);
});

// Set COGNIZ_OCR_URL to the running local preview URL to exercise the built application in Chrome.
if (process.env.COGNIZ_OCR_URL)
  test("scan a generated PNG, reject duplicates and download the reviewed CSV locally", async (t) => {
    const url = new URL(process.env.COGNIZ_OCR_URL);
    const disk = url.protocol === "file:" && !url.hostname;
    assert.ok(disk || ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    url.hash = "receipts";
    const { chromium } = await import("playwright");
    const { readFile } = await import("node:fs/promises");
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.on("pageerror", (err) => console.error(err.message));
    if (disk) await page.context().setOffline(true);
    page.setDefaultTimeout(12000);
    const blocked = [];
    await page.route("**/*", (route) => {
      const request = route.request();
      if (
        new URL(request.url()).origin === url.origin &&
        request.method() === "GET" &&
        (!disk || request.url().startsWith("file:"))
      )
        return route.continue();
      blocked.push(request.url());
      return route.abort();
    });
    await page.goto(url.href);
    const lines = [
      "CAPE FOODS",
      "RECEIPT 83746",
      "18/12/2026",
      "Subtotal    R 200.00",
      "VAT 15%     R  30.00",
      "TOTAL       R 230.00",
    ];
    const png = await page.evaluate((lines) => {
      const canvas = document.createElement("canvas");
      canvas.width = 760;
      canvas.height = 420;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 760, 420);
      ctx.font = "bold 42px Consolas, monospace";
      ctx.fillStyle = "black";
      lines.forEach((line, i) => ctx.fillText(line, 42, 62 + i * 58));
      return canvas.toDataURL().split(",")[1];
    }, lines);
    const tab = page.locator("#tool-receipts");
    await tab
      .locator("[data-file]")
      .setInputFiles({ name: "generated.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await tab.locator("[data-text]:enabled").waitFor();
    assert.equal(
      await tab.locator("[data-fault]").isVisible(),
      false,
      await tab.locator("[data-fault]").textContent(),
    );
    assert.equal(await tab.locator('[name="supplier"]').inputValue(), "CAPE FOODS");
    assert.equal(await tab.locator('[name="date"]').inputValue(), "2026-12-18");
    assert.equal(await tab.locator('[name="total"]').inputValue(), "230.00");
    assert.equal(await tab.locator('[name="vat"]').inputValue(), "30.00");
    await tab.locator("[data-add]").click();
    await tab.locator("[data-text]").fill(lines.join("\n"));
    assert.equal(await tab.locator("[data-add]").isDisabled(), true);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      tab.locator("[data-export]").click(),
    ]);
    const rows = parseCSV(await readFile(await download.path(), "utf8"));
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[1], ["2026-12-18", "CAPE FOODS", "83746", "Uncategorised", "230.00", "30.00"]);
    assert.deepEqual(blocked, []);
  });
