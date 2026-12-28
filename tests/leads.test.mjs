import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, csv } from "../shared.js";
import {
  applyDraftTemplate,
  readRegister,
  registerCsv,
  registerPrompt,
  restoreRegister,
  validateRegisterBackup,
} from "../tools/register.js";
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

test("business leads start blank, retain a custom threshold and last contact across reload", () => {
  const profile = { followUpDays: 8 };
  const empty = restoreRegister(null, leadSpec, profile, asOf);
  assert.equal(empty.threshold, 8);
  assert.deepEqual(empty.records, []);
  const called = leadSpec.sent.apply(base, check({}), asOf);
  const saved = { ...empty, threshold: 4, records: [called], selectedIndex: 0, languages: [[0, "af"]] };
  const restored = restoreRegister(JSON.parse(JSON.stringify(saved)), leadSpec, profile, asOf);
  assert.deepEqual(restored, saved);
  assert.equal(analyseLeads(restored.records, asOf, restored.threshold)[0].reason, "Too recent");
  for (const days of [0, -1, 366, 1.5, "3"]) {
    assert.throws(() => restoreRegister({ ...saved, threshold: days }, leadSpec, profile, asOf));
  }
  assert.doesNotThrow(() => leadSpec.validate(base, asOf));
  for (const change of [
    { name: "" },
    { phone: "" },
    { phone: "+27" },
    { email: "bad" },
    { last_contact: "2026-12-15" },
    { next_follow_up: "tomorrow" },
  ]) {
    assert.throws(() => leadSpec.validate({ ...base, ...change }, asOf));
  }
});

test("lead backup validation preserves held contacts, custom thresholds and saved drafts", () => {
  const fresh = restoreRegister(null, leadSpec, { followUpDays: 20 }, asOf);
  assert.deepEqual(validateRegisterBackup("leads", fresh), fresh);
  const data = {
    ...fresh,
    records: [base, { ...base, do_not_contact: "yes", crm_id: "v2" }],
    selectedIndex: 0,
    languages: [[0, "af"]],
    edits: [["0-af", "Vorige boodskap"]],
  };
  const copy = JSON.parse(JSON.stringify(data));
  assert.deepEqual(validateRegisterBackup("leads", copy), data);
  const restored = restoreRegister(copy, leadSpec, {}, asOf);
  assert.equal(ready(analyseLeads(restored.records, asOf)).length, 0);
  for (const change of [
    { threshold: null },
    { threshold: "3" },
    { threshold: 0 },
    { threshold: 366 },
    { asOf: null },
    { records: [{ ...base, phone: 0 }] },
    { records: [{ name: "Missing required columns" }] },
  ]) {
    assert.throws(() => validateRegisterBackup("leads", { ...copy, ...change }), /could not be read/);
  }
});

test("business imports with missing or blank preferences wait for review without changing the demo", () => {
  const blank = restoreRegister(null, leadSpec, {}, asOf);
  const unconfirmed = { ...base, do_not_contact: "" };
  assert.equal(analyseLeads([unconfirmed], asOf)[0].ready, true);
  assert.equal(leadSpec.prepare(unconfirmed).do_not_contact, "unknown");
  const restored = restoreRegister({ ...blank, records: [unconfirmed] }, leadSpec, {}, asOf);
  assert.equal(analyseLeads(restored.records, asOf)[0].ready, false);
  const permission = leadSpec.prepare({ ...unconfirmed, consent: "yes" });
  assert.equal(analyseLeads([permission], asOf)[0].ready, true);
});

test("replacement CSV keeps missing opt-outs, shared links and uncertain consent on hold", () => {
  const requested = { ...base, email: "Team@example.com" };
  const bridge = { ...base, email: "team@example.com", phone: "011 000 0123" };
  const unrelated = { ...base, phone: "082 000 0001" };
  const unused = { ...base, phone: "082 000 0002" };
  for (const flags of [
    { status: "unsubscribed" },
    { consent: "no" },
    { consent: "unknown" },
    { do_not_contact: "yes" },
  ]) {
    const excluded = { ...base, phone: "+27110000123", ...flags };
    const previous = [requested, bridge, excluded, unused];
    const incoming = [requested, unrelated];
    const merged = leadSpec.protect(previous, incoming);
    assert.equal(merged.length, 4);
    assert.deepEqual(
      ready(analyseLeads(merged, asOf)).map((r) => r.contact),
      ["+27820000001"],
    );
    assert.deepEqual(leadSpec.protect(merged, incoming), merged);
    const exact = leadSpec.protect([excluded], [{ ...base, phone: "011 000 0123" }]);
    assert.equal(exact.length, 1);
    assert.equal(ready(analyseLeads(exact, asOf)).length, 0);
    assert.deepEqual(incoming, [requested, unrelated]);
  }
});

test("AI lead helper never sends names, addresses, enquiry details or edits and skips restricted contacts", () => {
  const row = check({
    name: "Private Rio",
    email: "rio@example.com",
    enquiry: "Sensitive $& project",
    notes: "Details",
  });
  const prompt = registerPrompt(leadSpec, row, "en", "invalid-name@example.com");
  assert.match(prompt, /South African English/);
  assert.match(prompt, /\[TOPIC\]/);
  for (const secret of ["Private Rio", "example.com", "Sensitive", row.contact, base.phone, "Details"])
    assert.ok(!prompt.includes(secret));
  const template = "Hello [CUSTOMER], did you still need help with [TOPIC]?";
  assert.equal(
    applyDraftTemplate(template, leadSpec, row, { name: "Our Company" }, {}),
    "Hello Private Rio, did you still need help with Sensitive $& project?\n\nOur Company",
  );
  assert.throws(() => applyDraftTemplate("Hi [CUSTOMER]", leadSpec, row, {}, {}), /placeholder/);
  const blocked = check({ do_not_contact: "yes" });
  assert.throws(() => registerPrompt(leadSpec, blocked, "en"), /hold/);
  assert.throws(() => applyDraftTemplate(template, leadSpec, blocked, {}, {}), /hold/);
});
