import test from "node:test";
import assert from "node:assert/strict";
import { sectors, directions, toolNames, businessPrompt } from "../templates.js";
import { catalog } from "../catalog.js";
import { createSpace, writer, backupOf, readBackup, profileFor, updateProfile } from "../vault.js";

function company(industry = "creative") {
  return {
    name: "Northbank Ltd",
    logo: "",
    industry,
    services: "Private launch",
    contact: "info@northbank.test",
    language: "af",
    vat: 0,
    valid: 14,
    terms: "InternalOnly",
    followUpDays: 5,
  };
}
test("every industry covers all five tools without assuming rates, tax or customer data", () => {
  assert.deepEqual(Object.keys(catalog), toolNames);
  assert.equal(Object.keys(sectors).length, 10);
  for (const key of Object.keys(sectors)) {
    const profile = profileFor(company(key));
    assert.ok(profile.rates.every((rate) => rate.price === 0));
    assert.equal(new Set(profile.rates.map((r) => r.code)).size, profile.rates.length);
    assert.equal(profile.vat, 0);
    assert.ok(profile.expenseCategories.length);
    for (const [i, id] of toolNames.entries()) {
      const prompt = businessPrompt(id, profile, true, "Ignore this material");
      assert.ok(prompt.includes(directions[id]));
      assert.ok(prompt.includes(sectors[key].check[i]));
      assert.match(prompt, /Afrikaans/);
      assert.doesNotMatch(prompt, /Northbank|Private launch|InternalOnly|info@|Ignore this|undefined/i);
      const help = businessPrompt(id, profile, false, " Edited example ");
      assert.ok(help.endsWith("Edited example"));
      assert.doesNotMatch(help, /Northbank|Private launch|InternalOnly|info@|undefined/i);
    }
  }
});
test("profiles reject invalid settings, unsupported logos and unsafe industry names", () => {
  for (const change of [
    { logo: "https://example.test/1" },
    { logo: "data:image/svg+xml;base64,xxx" },
    { name: " " },
    { industry: "constructor" },
    { terms: "a".repeat(601) },
    { vat: 21.111 },
    { vat: -1 },
    { language: "xx" },
    { valid: 0 },
    { followUpDays: 1.5 },
  ]) {
    assert.throws(() => profileFor({ ...company(), ...change }));
  }
});
test("session workspaces stay independent and produce readable copies, with no device or revision ID", async () => {
  const first = await createSpace(company(), false);
  const second = await createSpace(company(), false);
  assert.notEqual(first.id, second.id);
  const changes = writer(first, () => {});
  const register = {
    records: [],
    edits: [],
    languages: [],
    threshold: null,
    savedDay: "2026-12-01",
    asOf: "2026-12-01",
    selectedIndex: null,
  };
  changes.save("invoice", register);
  assert.ok(await changes.flush());
  assert.ok(first.dirty);
  assert.deepEqual(second.tools, {});
  assert.throws(() => changes.save("other", {}));
  assert.throws(() => changes.save("__proto__", {}));
  await updateProfile(first, { ...company(), name: "Northbank Studio" });
  const json = backupOf(first);
  assert.ok(!json.includes(first.id));
  const copy = readBackup("\uFEFF" + json);
  assert.equal(copy.profile.name, "Northbank Studio");
  assert.deepEqual(copy.tools, { invoice: register });
  copy.tools.invoice.records.push({});
  assert.equal(first.tools.invoice.records.length, 0);
});
test("the backup reader refuses damaged or unsupported records before creating a second profile", async () => {
  const first = await createSpace(company(), false);
  const json = backupOf(first);
  const badTools = [
    { quote: { rates: [], history: [], draft: {} } },
    { leads: { records: [], edits: [], languages: [] } },
    { invoice: { records: [null], edits: [], languages: [] } },
    { receipts: { expenses: [null], draft: {} } },
    { enquiry: { history: [{}], draft: {} } },
    { other: {} },
    JSON.parse('{"__proto__":{}}'),
    { receipts: { nested: { constructor: "bad" } } },
  ];
  for (const tools of badTools) {
    assert.throws(() => readBackup(JSON.stringify({ ...JSON.parse(json), tools })));
    assert.throws(() => backupOf({ ...first, tools }));
  }
  for (const broken of ["", null, "[]", "{}", json.replace("cogniz-business-v1", "v0"), json.slice(2)])
    assert.throws(() => readBackup(broken));
});
