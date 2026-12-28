import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, csv } from "../shared.js";
import { readRegister, registerCsv } from "../tools/register.js";
import { analyseLeads, followUp, leadSpec, normalisePhone, sampleCSV } from "../tools/leads.js";

const asOf = "2026-12-14";
const base = {
  name: "A",
  phone: "082 000 1298",
  status: "open",
  last_contact: "2026-12-08",
  do_not_contact: "no",
};
const ready = (rows) => rows.filter((r) => r.ready);
const check = (fields) => analyseLeads([{ ...base, ...fields }], asOf)[0];

test("lead sample has 2 due, 1 duplicate and 4 other holds", () => {
  const records = readRegister(parseCSV(sampleCSV), leadSpec);
  const rows = analyseLeads(records);
  assert.deepEqual(
    ready(rows).map((r) => r.name),
    ["Thandi Mokoena", "Willem Smit"],
  );
  assert.deepEqual(
    rows
      .filter((r) => !r.ready)
      .map((r) => r.reason)
      .sort(),
    ["Closed", "Do not contact", "Duplicate", "Scheduled", "Too recent"],
  );
  assert.deepEqual(leadSpec.summary(rows, ready(rows)), [
    ["Follow-ups due", 2],
    ["Duplicate records", 1],
  ]);
  assert.match(followUp(rows[0], "en"), /office signage/);
  assert.match(followUp(rows[1], "af"), /tuinonderhoud/);
});

test("an opt-out or uncertain permission in any matching row overrides open records", () => {
  const source = readRegister(
    parseCSV(
      "name;phone;last_contact;status;unsubscribed;do_not_contact;opt_out\nZuri;+27 83 000 0462;2026-12-05;open;yes;no;no\nSuri;0830000462;2026-12-08;open;no;no;no",
    ),
    leadSpec,
  );
  assert.ok(analyseLeads(source, asOf).every((r) => r.reason === "Do not contact"));
  for (const extra of [
    { dnc: "ja" },
    { opted_out: "yes" },
    { email_opt_out: "true" },
    { do_not_call: "1" },
    { consent: "no" },
    { consent: "unknown" },
    { opt_in: "" },
    { uitgeteken: "J" },
    { toestemming: "nee" },
  ])
    assert.equal(ready(analyseLeads([base, { ...base, ...extra }], asOf)).length, 0);
  assert.equal(check({ consent: "yes", unsubscribed: "nee" }).ready, true);
});

test("Afrikaans lead headers, notes, phone, language and contacted state survive re-import", () => {
  const source = readRegister(
    parseCSV(
      "Naam;Selfoon;Laaste kontak;Status;Moenie kontak nie;Notas\nJan;+27 82 000 1000;2026-12-03;gekwoteer;nee;Bel Dinsdag",
    ),
    leadSpec,
  );
  const [row] = analyseLeads(source, asOf);
  assert.equal(row.ready, true);
  const output = registerCsv([leadSpec.sent.apply(source[0], row, asOf)], { csv }, new Map([[0, "af"]]));
  const restored = readRegister(parseCSV(output), leadSpec);
  assert.equal(restored[0].notas, "Bel Dinsdag");
  const [after] = analyseLeads(restored, asOf);
  assert.equal(after.lang, "af");
  assert.equal(after.contact, "+27820001000");
  assert.equal(after.reason, "Too recent");
});

test("international and South African phone normalisation survives spreadsheet protection", () => {
  for (const number of [
    "(082) 000-1298",
    "+27 82 000 1298",
    "0027820001298",
    "+27 (0) 820001298",
    "27820001298",
    "'+27820001298",
  ]) {
    assert.equal(normalisePhone(number), "+27820001298");
  }
  assert.equal(normalisePhone("+44 20 7000 0000"), "+442070000000");
  for (const invalid of ["", "abc", "123", "+27 82 000 128", "082 000 12345", "=SUM(A1)"])
    assert.equal(normalisePhone(invalid), "");
  const records = readRegister(
    parseCSV(
      csv([
        ["Name", "Phone", "Status", "Last contact"],
        ["Test", "+27 82 000 1298", "open", "2026-11-28"],
      ]),
    ),
    leadSpec,
  );
  assert.equal(ready(analyseLeads([...records, base], asOf)).length, 1);
});

test("transitive duplicate chains share opt-outs and closure across contacts", () => {
  for (const override of [
    { status: "closed/won" },
    { status: "won" },
    { status: "closed-won" },
    { status: "lost" },
    { status: "unsubscribed" },
    { do_not_contact: "YES" },
    { do_not_contact: "x" },
  ]) {
    const a = { ...base, email: "TEAM@EXAMPLE.com" };
    const b = { ...base, email: "team@example.com", phone: "011 000 0000" };
    const c = { ...base, phone: "+27 11 000 0000", ...override };
    for (const list of [
      [a, b, c],
      [c, b, a],
      [c, a, b],
    ])
      assert.equal(ready(analyseLeads(list, asOf)).length, 0);
  }
});

test("only newest entry generates a draft, contacting it suppresses older records", () => {
  const record = { ...base, last_contact: "2026-12-11" };
  const row = ready(analyseLeads([record, base], asOf, 3))[0];
  assert.equal(row.index, 0);
  assert.equal(ready(analyseLeads([record, base], asOf, 4)).length, 0);
  const updated = leadSpec.sent.apply(record, row, asOf);
  assert.equal(ready(analyseLeads([updated, base], asOf)).length, 0);
  assert.equal(updated.last_contact, asOf);
  assert.equal(record.last_contact, "2026-12-11");
  assert.equal(ready(analyseLeads([{ ...base, next_follow_up: "2026-12-21" }, record], asOf)).length, 0);
});

test("solid dates, recognised status and at least one contact method required", () => {
  for (const fields of [
    { phone: "" },
    { phone: "bad", email: "missing@dot" },
    { status: "" },
    { status: "unknown" },
    { do_not_contact: "maybe" },
    { last_contact: "2026-12-15" },
    { last_contact: "2026-11-31" },
    { next_follow_up: "tomorrow" },
  ]) {
    assert.equal(check(fields).ready, false);
  }
  assert.equal(check({ phone: "", email: "a@example.com", next_follow_up: asOf }).ready, true);
  assert.throws(
    () => readRegister(parseCSV("name,status,last_contact\nA,open,2026-12-01"), leadSpec),
    /email or phone/,
  );
});
