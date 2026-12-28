import { age, cleanText, mountRegister, registerColumns, shiftDate, todaySA } from "./register.js";

const today = todaySA();
const date = (days) => shiftDate(today, days);
export const sampleCSV = [
  "invoice_no,client,amount,due_date,status,stage_sent,last_reminder,promise_date,language",
  "F101,Karoo Cabinets,4800," + date(-10) + ",paid,0,,,en",
  "F102,Cape Cycle Co,3200," + date(-12) + ",unpaid,0,,,af",
  "F103,Moss Studio,6200," + date(-21) + ",disputed,0,,,en",
  "F104,Bay Catering,1500," + date(-8) + ",unpaid,1," + today + ",,en",
  "F105,Pine Guesthouse,3000," + date(-16) + ",unpaid,1," + date(-8) + "," + date(2) + ",af",
].join("\n");

export function rand(value) {
  const raw = cleanText(value).replace(/^(?:zar|r)\s*/i, "");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:[ \u00a0]\d{3})+)(?:\.\d{1,2})?$/.test(raw)) return null;
  const [units, cents = ""] = raw.replace(/[, \u00a0]/g, "").split(".");
  const valueInCents = Number(units) * 100 + Number(cents.padEnd(2, "0"));
  return valueInCents <= 1e12 ? valueInCents / 100 : null;
}

function stage(days) {
  return days >= 30 ? 3 : days >= 14 ? 2 : days >= 7 ? 1 : 0;
}

const names = ["", "Friendly reminder", "Second reminder", "Final reminder"];
const norm = (v) => cleanText(v).toLowerCase();
const active = new Set([
  "open",
  "unpaid",
  "overdue",
  "outstanding",
  "onbetaal",
  "agterstallig",
  "uitstaande",
]);
const paid = new Set(["paid", "settled", "betaal", "vereffen"]);
const disputed = new Set(["disputed", "dispute", "on hold", "hold", "betwis", "in dispuut", "op ys"]);
const negative = new Set(["", "no", "n", "false", "0", "nee", "onwaar"]);
const disputeFields = ["disputed", "is_disputed", "dispute", "on_hold", "hold", "betwis", "dispuut"];
const balanceFields = [
  "balance",
  "balance_due",
  "amount_due",
  "amount_outstanding",
  "outstanding_balance",
  "outstanding_amount",
  "outstanding",
  "saldo",
  "uitstaande_saldo",
  "uitstaande_bedrag",
];
const paymentFields = [
  "paid",
  "paid_amount",
  "amount_paid",
  "payment_received",
  "payments",
  "payment_amount",
  "paid_to_date",
  "has_paid",
  "is_paid",
  "partial_payment",
  "part_paid",
  "paid_date",
  "date_paid",
  "payment_date",
  "betaal",
  "bedrag_betaal",
  "betaalde_bedrag",
  "betaling_ontvang",
  "betaaldatum",
  "gedeeltelik_betaal",
];

// A second amount may be a part-payment, credit or stale export. Never infer which figure is correct.
function paymentConflict(record, amount) {
  return (
    balanceFields.some((key) => cleanText(record[key]) && rand(record[key]) !== amount) ||
    paymentFields.some((key) => !negative.has(norm(record[key])) && rand(record[key]) !== 0) ||
    (cleanText(record.payment_status) && !active.has(norm(record.payment_status))) ||
    (cleanText(record.betalingstatus) && !active.has(norm(record.betalingstatus)))
  );
}

export function analyseInvoices(records, asOf = todaySA()) {
  const ids = new Set(),
    duplicates = new Set();
  for (const entry of records) {
    const id = norm(entry.invoice_no);
    if (ids.has(id)) duplicates.add(id);
    ids.add(id);
  }
  return records
    .map((entry, index) => {
      const id = cleanText(entry.invoice_no),
        name = cleanText(entry.client);
      const status = norm(entry.status),
        amount = rand(entry.amount);
      const due = cleanText(entry.due_date),
        days = age(due, asOf);
      const sent = cleanText(entry.last_reminder),
        promised = cleanText(entry.promise_date);
      const last = age(sent, asOf),
        wait = age(promised, asOf);
      const number = stage(days),
        past = cleanText(entry.stage_sent) || "0";
      const row = {
        index,
        name: name || "Missing customer",
        detail: id || "Missing ID",
        contact: cleanText(entry.email),
        amount: amount ?? undefined,
        measure: "Check amount",
        ready: false,
        lang: norm(entry.language).startsWith("af") ? "af" : "en",
        stage: number,
        due,
        context: [id, due && "Due " + due, days > 0 && days + " days overdue"].filter(Boolean).join(" · "),
        counted: Boolean(id && !duplicates.has(norm(id)) && amount !== null),
      };
      const hold = (reason, explain) => ({ ...row, reason, explain });
      if (!id || !name)
        return hold(
          "Missing details",
          "Add the invoice number and customer name before drafting a reminder.",
        );
      if (duplicates.has(norm(id)))
        return hold(
          "Duplicate ID",
          "Check both records against your invoice system. All copies of this ID are excluded from both totals.",
        );
      if (paid.has(status))
        return hold("Paid", "The register already shows this invoice as paid. No reminder is needed.");
      if (disputed.has(status) || disputeFields.some((key) => !negative.has(norm(entry[key])))) {
        return hold("On hold", "Resolve the dispute or hold with the customer before following up.");
      }
      if (!active.has(status))
        return hold(
          "Check status",
          "Use open, unpaid, overdue or outstanding only for a verified unpaid balance. Reconcile partial payments first.",
        );
      if (amount === null || amount <= 0)
        return hold(
          "Check amount",
          "Use a positive rand amount with a decimal point and up to two decimal places.",
        );
      if (paymentConflict(entry, amount))
        return hold(
          "Check payment",
          "Another column suggests a payment or different balance. Check the ledger and bank, then import a reconciled copy showing only the verified balance due.",
        );
      if (days === null || (sent && (last === null || last < 0)) || (promised && wait === null)) {
        return hold(
          "Check dates",
          "Use YYYY-MM-DD for all dates. A recorded reminder cannot be after the review date.",
        );
      }
      if (!/^[0-3]$/.test(past))
        return hold("Check stage", "Use 0 for no reminders yet, then 1, 2 or 3 for the last stage sent.");
      if (promised && wait <= 0)
        return hold(
          "Payment promised",
          "The customer agreed to pay by " + promised + ". Check the bank after that date.",
        );
      if (last === 0) return hold("Reminded today", "A reminder is already recorded for the review date.");
      if (!number)
        return hold("Too early", "The first reminder becomes due seven days after the invoice due date.");
      const previous = Math.max(Number(past), sent ? stage(age(due, sent)) : 0);
      if (previous >= number)
        return hold(
          "Already reminded",
          "This stage or a later one has been recorded. Check the history before further action.",
        );
      return { ...row, ready: true, reason: names[number] };
    })
    .sort((a, b) => Number(b.ready) - Number(a.ready) || b.stage - a.stage);
}

export function reminder(row, lang, ui) {
  const sum = ui.money(row.amount);
  if (lang === "af") {
    const closing = [
      "",
      "Kan julle asseblief laat weet wanneer ons betaling kan verwag?",
      "Kan julle asseblief die betaaldatum bevestig of laat weet as daar ’n probleem met die faktuur is?",
      "Ons wil graag dié rekening afhandel. Kan julle asseblief vandag nog die betaaldatum bevestig?",
    ][row.stage];
    return (
      "Hallo " +
      row.name +
      ",\n\nVolgens ons rekords is " +
      sum +
      " op faktuur " +
      row.detail +
      " nog uitstaande. Die betaaldatum was " +
      row.due +
      ". " +
      closing +
      "\n\nAs julle reeds betaal het, stuur asseblief die verwysing sodat ons dit kan naspoor. Baie dankie!"
    );
  }
  const closing = [
    "",
    "Could you let us know when to expect payment?",
    "Could you confirm the payment date or let us know if there’s a problem with the invoice?",
    "We’d like to close this account item. Please confirm a payment date today.",
  ][row.stage];
  return (
    "Hi " +
    row.name +
    ",\n\nOur records show " +
    sum +
    " outstanding on invoice " +
    row.detail +
    ", due on " +
    row.due +
    ". " +
    closing +
    "\n\nIf you’ve already paid, please send the payment reference so we can match it. Thank you!"
  );
}

function total(rows) {
  return rows.reduce((sum, row) => sum + (row.counted ? Math.round(row.amount * 100) : 0), 0) / 100;
}

function validateInvoice(entry, asOf) {
  if (!entry.invoice_no || !entry.client) throw Error("Enter an invoice number and a customer.");
  const amount = rand(entry.amount);
  if (amount === null || (amount === 0 && !paid.has(norm(entry.status))))
    throw Error(
      "Enter a positive rand balance with up to two decimals. Only paid invoices may have a zero balance.",
    );
  if (age(entry.due_date, asOf) === null) throw Error("Choose a valid due date.");
  if (entry.promise_date && age(entry.promise_date, asOf) === null)
    throw Error("Check the promised payment date.");
  const sent = age(entry.last_reminder, asOf);
  if (entry.last_reminder && (sent === null || sent < 0))
    throw Error("The last reminder must be on or before the review date.");
  if (!/^[0-3]$/.test(entry.stage_sent || "0")) throw Error("Select the last reminder stage.");
}

export const invoiceSpec = {
  label: "invoice",
  blankHint: "Add a verified balance, or import a spreadsheet from your accounting system.",
  fields: [
    ["invoice_no", "Invoice number", "text", true],
    ["client", "Customer name", "text", true],
    ["amount", "Current balance (R)", "text", true],
    ["due_date", "Due date", "date", true],
    [
      "status",
      "Invoice status",
      [
        ["unpaid", "Unpaid"],
        ["paid", "Paid"],
        ["disputed", "Disputed / on hold"],
      ],
      true,
    ],
    ["email", "Customer email", "email"],
    ["promise_date", "Payment promised by", "date"],
    ["last_reminder", "Last reminder", "date"],
    [
      "stage_sent",
      "Last stage sent",
      [
        ["0", "None"],
        ["1", "Friendly"],
        ["2", "Second"],
        ["3", "Final"],
      ],
    ],
  ],
  validate: validateInvoice,
  entryHint:
    "Check the bank first. If partly paid, enter only the verified balance still owing. Leave dates blank if no reminder or promise has been made.",
  id: "invoice",
  title: "Invoice register",
  draftTitle: "Reminder draft",
  noun: "invoices",
  sampleCSV,
  required: registerColumns.invoice,
  aliases: {
    invoice: "invoice_no",
    invoice_id: "invoice_no",
    invoice_number: "invoice_no",
    faktuur: "invoice_no",
    faktuurnommer: "invoice_no",
    faktuur_nr: "invoice_no",
    customer: "client",
    name: "client",
    klant: "client",
    klient: "client",
    naam: "client",
    bedrag: "amount",
    amount_zar: "amount",
    bedrag_zar: "amount",
    due: "due_date",
    vervaldatum: "due_date",
    sperdatum: "due_date",
    faktuurstatus: "status",
    last_reminder_date: "last_reminder",
    laaste_herinnering: "last_reminder",
    beloofde_betaaldatum: "promise_date",
    taal: "language",
    lang: "language",
  },
  importGuide:
    "Use invoice_no, client, amount (current balance in rand, e.g. 1500.50), due_date (YYYY-MM-DD) and status. Eligible statuses include open, unpaid, overdue, outstanding, onbetaal, agterstallig and uitstaande. Mark settled or disputed invoices paid or disputed. Include stage_sent (0–3), last_reminder, promise_date and language (en or af) if known. Reconcile any payments first. Payment flags, conflicting balances or disputes can pause a reminder.",
  ruleNote: "The register includes paid invoices. Reminders fall due at 7, 14 and 30 days overdue.",
  draftNote: "Check the bank before sending. Mark a reminder only after you send it yourself.",
  clearText: "No reminders are due. Select an invoice to see why it was held back.",
  analyse: analyseInvoices,
  compose: reminder,
  summary: (rows, ready, currency) => [
    ["Register total", currency(total(rows))],
    ["To follow up", currency(total(ready))],
  ],
  sentLabel: "Mark as reminded",
  sent: {
    feedback: (row) => row.detail + " recorded as reminded.",
    apply: (record, row, day) => ({ ...record, stage_sent: String(row.stage), last_reminder: day }),
  },
  extra: {
    icon: "banknote",
    label: "Payment just arrived",
    feedback: (row) => row.detail + " marked as paid. Reminder removed.",
    apply: (record) => ({ ...record, status: "paid" }),
  },
};

export function mount(root, ui) {
  return mountRegister(root, ui, invoiceSpec);
}
