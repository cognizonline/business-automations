import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, money, csv } from "../shared.js";
import {
  age,
  applyDraftTemplate,
  readRegister,
  registerCsv,
  registerPrompt,
  restoreRegister,
  validateRegisterBackup,
  shiftDate,
  signDraft,
} from "../tools/register.js";
import { analyseInvoices, invoiceSpec, rand, reminder, sampleCSV } from "../tools/invoice.js";

const asOf = "2026-12-14";
const base = {
  client: "Test Co",
  invoice_no: "I-7",
  status: "unpaid",
  amount: "1025.45",
  due_date: "2026-12-07",
};
const check = (fields) => analyseInvoices([{ ...base, ...fields }], asOf)[0];

test("invoice example reduces R18,700 to R3,200, then zero after bank reconciliation", () => {
  const source = readRegister(parseCSV(sampleCSV), invoiceSpec);
  const rows = analyseInvoices(source);
  const ready = rows.filter((r) => r.ready);
  assert.deepEqual(
    ready.map((r) => r.detail),
    ["F102"],
  );
  assert.deepEqual(invoiceSpec.summary(rows, ready, money), [
    ["Register total", "R18,700.00"],
    ["To follow up", "R3,200.00"],
  ]);
  const item = ready[0];
  const original = source[item.index];
  source[item.index] = invoiceSpec.extra.apply(original);
  assert.equal(original.status, "unpaid");
  assert.equal(analyseInvoices(source).filter((r) => r.ready).length, 0);
  assert.equal(invoiceSpec.summary(analyseInvoices(source), [], money)[1][1], "R0.00");
});

test("invoice reminder stages, last-minute payments and same-stage suppression", () => {
  for (const [days, expected] of [
    [-2, 0],
    [0, 0],
    [6, 0],
    [7, 1],
    [13, 1],
    [14, 2],
    [29, 2],
    [30, 3],
    [90, 3],
  ]) {
    const row = check({ due_date: shiftDate(asOf, -days) });
    assert.equal(row.ready, expected > 0);
    assert.equal(row.stage, expected);
  }
  const sent = invoiceSpec.sent.apply(base, check({}), asOf);
  const [repeat] = analyseInvoices([sent], asOf);
  assert.equal(repeat.reason, "Reminded today");
  assert.equal(analyseInvoices([sent], "2026-12-16")[0].reason, "Already reminded");
  assert.equal(analyseInvoices([sent], "2026-12-21")[0].stage, 2);
  assert.equal(check({ last_reminder: "2026-12-13", due_date: "2026-12-06" }).ready, false);
  assert.equal(check({ stage_sent: "3", due_date: "2026-01-01" }).ready, false);
  assert.equal(check({ promise_date: asOf }).ready, false);
  assert.equal(check({ promise_date: "2026-12-13" }).ready, true);
  for (const status of ["Paid", "disputed", "hold", "partial", "", "bad", "void"])
    assert.equal(check({ status }).ready, false);
});

test("invoice import preserves starter pack format and safely rejects malformed data", () => {
  const cells = parseCSV(
    "invoice_no,client,email,amount,issued,due_date,status,stage_sent,note\nINV-1,ABC,a@example.com,147.3,2026-11-01,2026-11-15,unpaid,1,Example",
  );
  const list = readRegister(cells, invoiceSpec);
  assert.equal(analyseInvoices(list, asOf)[0].ready, true);
  assert.equal(rand("R 1,025.45"), 1025.45);
  assert.equal(rand("ZAR 1 025.4"), 1025.4);
  for (const amount of ["", "1.001", "12,76", "1e4", "5000.0abc", "-1", "1 2 3", "0", "1,20,000"])
    assert.equal(check({ amount }).ready, false);
  for (const due_date of ["", "2026-02-29", "2026-05-40", "abc", "01/02/26"])
    assert.equal(check({ due_date }).ready, false);
  assert.equal(age("2028-02-29", "2028-03-01"), 1);
  for (const extra of [{ stage_sent: "?" }, { last_reminder: "2026-12-15" }, { promise_date: "invalid" }])
    assert.equal(check(extra).ready, false);
  assert.throws(() => readRegister(parseCSV("client,name\nAda,Ada"), invoiceSpec), /different name/);
  assert.throws(() => readRegister(parseCSV("invoice_no,client\nINV-1,ABC"), invoiceSpec), /amount/);
  assert.throws(() => readRegister([...cells, ["INV-2"]], invoiceSpec), /Row 3/);
});

test("all copies of duplicate invoice IDs held and omitted from totals", () => {
  const rows = analyseInvoices([base, { ...base, invoice_no: " i-7 ", status: "paid" }], asOf);
  assert.ok(rows.every((r) => r.reason === "Duplicate ID"));
  assert.equal(invoiceSpec.summary(rows, [], money)[0][1], "R0.00");
});

test("reconcile conflicting balances, disputed flags and payment columns before drafting", () => {
  const source = readRegister(
    parseCSV(
      "Invoice,Customer,Amount (ZAR),Due,Status,Amount paid,Balance,Disputed\nPP1,Cape Traders,5400,2026-11-01,open,5000,400,no\nPP2,Vega,4300.90,2026-11-01,open,0,4300.90,Y\nPP3,Owl,4500,2026-11-01,open,0.00,4500,no",
    ),
    invoiceSpec,
  );
  const rows = analyseInvoices(source, asOf);
  assert.deepEqual(
    rows.filter((row) => row.ready).map((row) => row.detail),
    ["PP3"],
  );
  assert.deepEqual(
    invoiceSpec.summary(
      rows,
      rows.filter((row) => row.ready),
      money,
    )[1],
    ["To follow up", "R4,500.00"],
  );
  for (const extra of [
    { balance: 0 },
    { balance_due: "900" },
    { paid_amount: "500" },
    { paid: "Y" },
    { disputed: "unknown" },
    { payment_status: "partial" },
    { betaling_ontvang: "ja" },
    { saldo: "0.00" },
    { betwis: "J" },
  ]) {
    assert.equal(check(extra).ready, false);
  }
  assert.equal(check({ balance_due: "1025.45", paid_amount: "0", disputed: "nee" }).ready, true);
});

test("Afrikaans invoice headers and reminder history survive re-import", () => {
  const source = readRegister(
    parseCSV(
      "Faktuurnommer;Kliënt;Bedrag;Vervaldatum;Status;Nota\nI-3;Oos;165.75;2026-12-07;onbetaal;Bel eers",
    ),
    invoiceSpec,
  );
  const [row] = analyseInvoices(source, asOf);
  assert.equal(row.ready, true);
  assert.equal(row.name, "Oos");
  const output = registerCsv([invoiceSpec.sent.apply(source[0], row, asOf)], { csv }, new Map([[0, "af"]]));
  const restored = readRegister(parseCSV(output), invoiceSpec);
  assert.equal(restored[0].nota, "Bel eers");
  assert.equal(restored[0].language, "af");
  assert.equal(analyseInvoices(restored, asOf)[0].reason, "Reminded today");
  for (const status of ["betaal", "vereffen", "in dispuut", "gedeeltelik betaal"])
    assert.equal(check({ status }).ready, false);
});

test("invoice drafts reference exact invoice, amount and date in both languages", () => {
  const row = check({});
  for (const lang of ["en", "af"]) {
    const draft = reminder(row, lang, { money });
    for (const expected of [
      "I-7",
      "R1,025.45",
      "2026-12-07",
      "Test Co",
      lang === "en" ? "payment" : "betaling",
    ])
      assert.ok(draft.includes(expected));
    assert.equal(parseCSV(csv([["draft"], [draft]]))[1][0], draft);
  }
});

test("business invoice register begins empty, restores drafts and reapplies the paid hold", () => {
  const blank = restoreRegister(null, invoiceSpec, {}, asOf);
  assert.deepEqual(blank.records, []);
  const paid = invoiceSpec.extra.apply(base);
  const snapshot = {
    ...blank,
    records: [base, { ...paid, invoice_no: "I-8" }],
    languages: [[0, "af"]],
    edits: [
      ["0-af", "Hallo"],
      ["0-en", "Hi"],
    ],
    selectedIndex: 0,
  };
  const restored = restoreRegister(JSON.parse(JSON.stringify(snapshot)), invoiceSpec, {}, asOf);
  assert.deepEqual(restored, snapshot);
  const rows = analyseInvoices(restored.records, asOf);
  assert.deepEqual(
    rows.map((r) => r.ready),
    [true, false],
  );
  assert.equal(restoreRegister(snapshot, invoiceSpec, {}, "2026-12-15").asOf, "2026-12-15");
  for (const changes of [
    { records: [{ ...base, amount: {} }] },
    { records: [{}] },
    { selectedIndex: 2 },
    { edits: [["1-zz", "Test"]] },
    { edits: [["0-af", "A".repeat(3001)]] },
    { languages: [[2, "en"]] },
    { asOf: "2026-02-29" },
    { savedDay: null },
  ])
    assert.throws(
      () => restoreRegister({ ...snapshot, ...changes }, invoiceSpec, {}, asOf),
      /could not be read/,
    );
});

test("backup validation requires every invoice metadata field and leaves the original untouched", () => {
  const good = {
    ...restoreRegister(null, invoiceSpec, {}, asOf),
    records: [base, { ...base, invoice_no: "I-22", status: "disputed", amount: "check bank", notes: "R&D" }],
    languages: [
      [0, "af"],
      [1, "en"],
    ],
    edits: [
      ["0-en", "English"],
      ["0-af", "Afrikaans"],
    ],
    selectedIndex: 1,
  };
  const snapshot = JSON.parse(JSON.stringify(good));
  assert.equal(validateRegisterBackup("invoice", snapshot), snapshot);
  assert.deepEqual(snapshot, good);
  for (const key of Object.keys(snapshot)) {
    const partial = { ...snapshot };
    delete partial[key];
    assert.throws(() => validateRegisterBackup("invoice", partial), /could not be read/);
  }
  for (const malformed of [
    null,
    [],
    {},
    { ...snapshot, extra: true },
    { ...snapshot, threshold: 4 },
    {
      ...snapshot,
      edits: [
        ["0-en", "First"],
        ["0-en", "Lost"],
      ],
    },
    { ...snapshot, edits: [["00-af", "Lost"]] },
    {
      ...snapshot,
      languages: [
        [0, "en"],
        [0, "af"],
      ],
    },
    { ...snapshot, selectedIndex: undefined },
    { ...snapshot, savedDay: "2026-04-31" },
  ]) {
    assert.throws(() => validateRegisterBackup("invoice", malformed));
  }
  assert.throws(() => validateRegisterBackup("leads", snapshot));
  assert.throws(() => validateRegisterBackup("receipts", snapshot));
});

test("CSV and backup imports reject reserved headers before storing customer records", () => {
  for (const header of ["constructor", "prototype", "__proto__"]) {
    const cols = Object.keys(base);
    for (const variant of [header, " " + header.toUpperCase() + " "]) {
      assert.throws(
        () =>
          readRegister(
            [
              [...cols, variant],
              [...Object.values(base), "extra"],
            ],
            invoiceSpec,
          ),
        /reserved column/,
      );
    }
    const backup = {
      ...restoreRegister(null, invoiceSpec, {}, asOf),
      records: [{ ...base, [header]: "value" }],
    };
    assert.throws(() => validateRegisterBackup("invoice", JSON.parse(JSON.stringify(backup))));
  }
});

test("manual invoice validation catches bad balances, dates and stages", () => {
  assert.doesNotThrow(() => invoiceSpec.validate(base, asOf));
  assert.doesNotThrow(() => invoiceSpec.validate({ ...base, amount: "0", status: "paid" }, asOf));
  for (const change of [
    { client: "" },
    { invoice_no: "" },
    { amount: "0" },
    { amount: "-400" },
    { due_date: "2026-02-29" },
    { last_reminder: "2026-12-15" },
    { stage_sent: "8" },
  ]) {
    assert.throws(() => invoiceSpec.validate({ ...base, ...change }, asOf));
  }
});

test("invoice AI request excludes identifiers and amounts, checked reply is filled in locally", () => {
  const profile = { name: "My Workshop", contact: "office@example.com" };
  const row = check({ client: "R&D $&", email: "list@example.com", notes: "Confidential" });
  const prompt = registerPrompt(invoiceSpec, row, "af", "trades");
  assert.match(prompt, /Afrikaans/);
  assert.match(prompt, /trades and repairs/);
  for (const secret of ["R&D", "example.com", base.invoice_no, base.amount, base.due_date, "Confidential"])
    assert.ok(!prompt.includes(secret));
  const template =
    "Hallo [CUSTOMER], wanneer kan ons [AMOUNT] vir [INVOICE] verwag? Dit was op [DUE] betaalbaar.";
  const result = applyDraftTemplate(template, invoiceSpec, row, profile, { money });
  assert.equal(
    result,
    signDraft(
      "Hallo R&D $&, wanneer kan ons " +
        money(row.amount) +
        " vir I-7 verwag? Dit was op 2026-12-07 betaalbaar.",
      profile,
    ),
  );
  assert.ok(result.endsWith("My Workshop\noffice@example.com"));
  for (const extra of [
    "[CUSTOMER]",
    "[EXTRA]",
    "]",
    "example@example.com",
    " 60 days",
    " https://example.com",
  ]) {
    assert.throws(() => applyDraftTemplate(template + extra, invoiceSpec, row, profile, { money }));
  }
  const blocked = check({ status: "disputed" });
  assert.throws(() => registerPrompt(invoiceSpec, blocked, "en"), /hold/);
  assert.throws(() => applyDraftTemplate(template, invoiceSpec, blocked, profile, { money }), /hold/);
});
