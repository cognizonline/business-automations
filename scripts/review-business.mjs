import { chromium } from "playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readBackup } from "../vault.js";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const url = "http://127.0.0.1:" + (process.env.PORT || 9520) + "/";
const context = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const errors = [],
  bad = [];
const page = await context.newPage();
context.setDefaultTimeout(4000);
function monitor(p) {
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  p.on("response", (r) => {
    if (!r.ok() && r.status() !== 304) errors.push(r.status() + " " + r.url());
  });
}
monitor(page);
await context.route("**/*", (r) => {
  const u = r.request().url();
  if ((u.startsWith(url) || /^(blob|file|data):/.test(u)) && r.request().method() === "GET")
    return r.continue();
  errors.push("External or unexpected request " + u.slice(0, 80));
  return r.abort();
});
mkdirSync("review", { recursive: true });
const at = (s) => page.locator(s);
const click = async (s) => at(s).click();
const fill = async (s, v) => at(s).fill(v);
const val = async (s) => at(s).inputValue();
const shot = async (name, width = 1440, height = 960) => {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector("dialog")?.scrollTo(0, 0);
  });
  await page.screenshot({
    style: "#toast{display:none!important}",
    path: "review/business-" + name + "-" + width + ".png",
    animations: "disabled",
  });
};
const checkPage = async (label) => {
  if (!(await page.evaluate(() => typeof window.axe === "object")))
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const report = await page.evaluate(async () => ({
    violations: (await axe.run()).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
    overflow: document.documentElement.scrollWidth - innerWidth,
    modalOverflow: Array.from(document.querySelectorAll("dialog[open]")).some(
      (x) => x.scrollWidth > x.clientWidth + 1,
    ),
  }));
  if (report.violations.length || report.overflow > 1 || report.modalOverflow) {
    bad.push([label, report]);
    console.error(label, JSON.stringify(report).slice(0, 580));
  }
};
const fit = async (name) => {
  await shot(name);
  await checkPage(name);
  await shot(name, 390, 844);
  await checkPage(name + " mobile");
  await page.setViewportSize({ width: 1440, height: 960 });
};
const saved = async (p = page) => p.getByText("Saved on this device", { exact: true }).waitFor();
const tab = async (id) => {
  await click("#tab-" + id);
  await at("#tool-" + id).waitFor();
  console.log(id);
};
const getFile = async (s) => {
  const downloading = page.waitForEvent("download");
  await click(s);
  return readFileSync(await (await downloading).path(), "utf8");
};
const submit = "#business-form button[type=submit]";
const name = "#business-form [name=name]";
const studio = "Northbank Studio";
const age = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
const openAI = async (id) => {
  await click("[data-biz=ai]");
  await click("[data-task]");
  const initial = await val("#biz-prompt");
  assert.match(initial, /creative & digital services/i);
  assert.doesNotMatch(initial, /northbank|studio@example|Sipho|AB-5912|Brightline|Jade|NB-140|2645/i);
  await fill("#biz-data", "Short example for " + id);
  assert.ok((await val("#biz-prompt")).endsWith("Short example for " + id));
  if (id === "quote") await fit("ai");
  await click("[data-onboard]");
  assert.doesNotMatch(await val("#biz-prompt"), /Short example/);
  await click("[data-close]");
};
try {
  await page.goto(url + "#quote");
  await click("#business-start");
  await fill(name, studio);
  await at("#business-form [name=industry]").selectOption("creative");
  await fill("#business-form [name=contact]", "studio@example.test");
  const logo = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 100;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#16484a";
    ctx.fillRect(0, 0, 100, 100);
    ctx.font = "bold 52px Arial";
    ctx.fillStyle = "#aff7ca";
    ctx.fillText("NB", 12, 68);
    return c.toDataURL().split(",")[1];
  });
  await at("#biz-logo-file").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(logo, "base64"),
  });
  await at(".biz-avatar img").waitFor();
  await checkPage("setup form");
  await fit("setup");
  await click(".biz-prefs summary");
  await fill("#business-form [name=vat]", "15");
  await fill("#business-form [name=followUpDays]", "4");
  await fill("#business-form [name=terms]", "Includes one revision. Raw footage supplied by client.");
  await click(submit);
  await saved();
  console.log("Created studio");
  assert.equal(await at(".biz-identity h1").innerText(), studio);
  const q = "#tool-quote ";
  await at(q + "[data-rate=price]")
    .nth(0)
    .fill("600");
  await at(q + "[data-rate=price]")
    .nth(1)
    .fill("250");
  await click(q + "[data-q=commit]");
  await fill(q + "[name=customer]", "Brightline Media");
  await fill(q + "[name=request]", "Edit two product videos and supply English subtitles for each.");
  await fill(q + "[name=qty-EDIT]", "3");
  await fill(q + "[name=qty-SUB]", "2");
  await click(q + ".q-build");
  const total = async () =>
    assert.equal((await at(q + ".q-total strong").innerText()).replace(/\D/g, ""), "264500");
  await total();
  await at(q + ".q-logo").waitFor();
  await click(q + "[data-q=save]");
  await saved();
  await at(q + "[data-view]")
    .first()
    .waitFor();
  await fit("quote");
  await page.evaluate(() => document.body.classList.add("printing-quote"));
  await page.emulateMedia({ media: "print" });
  assert.equal(await at("#business-head").isVisible(), false);
  await total();
  await page.pdf({
    path: "review/business-quote.pdf",
    format: "A4",
    printBackground: true,
    margin: { top: "14mm", bottom: "14mm", left: "15mm", right: "15mm" },
  });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => document.body.classList.remove("printing-quote"));
  await openAI("quote");
  await click(q + "[data-q=new]");
  await at(q + "[name=mode]").selectOption("ai");
  await fill(q + "[name=request]", "3 hours of editing and 2 subtitle files");
  await click(q + "[data-q=prompt]");
  const ai = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(ai, /EDIT/);
  assert.doesNotMatch(ai, /Brightline|Northbank/);
  await fill(
    q + "[name=ai]",
    '{"items":[{"code":"EDIT","qty":3},{"code":"SUB","qty":2}],"site_visit":false}',
  );
  await fill(q + "[name=customer]", "Harbour Films");
  await click(q + "[data-q=apply]");
  await at(q + "[name=verified]").check();
  await click(q + ".q-build");
  await total();
  await saved();
  for (const id of ["invoice", "leads"]) {
    const lead = id === "leads";
    await tab(id);
    const area = "#tool-" + id + " ";
    const rg = (k) => area + "[data-reg=" + k + "]";
    if (lead) assert.equal(await val(rg("days")), "4");
    await click(rg("add"));
    const field = (k) => rg("recordForm") + " [name=" + k + "]";
    for (const [key, value] of Object.entries(
      lead
        ? { name: "Jade", enquiry: "Event filming", last_contact: age, email: "jade@example.test" }
        : {
            invoice_no: "NB-140",
            client: "Brightline Media",
            amount: "2645",
            due_date: age,
            email: "accounts@example.test",
          },
    ))
      await fill(field(key), value);
    if (lead) await at(field("do_not_contact")).selectOption("no");
    assert.equal(await at("#biz-status").innerText(), "Unsaved entry");
    await click("[data-biz=manage]");
    await click("[data-new-profile]");
    assert.match(await at("[data-access-error]").innerText(), /open form/);
    await click("[data-close]");
    await checkPage("form " + id);

    await click(rg("recordForm") + " button[type=submit]");
    await at(rg("message")).waitFor();
    await click(area + ".reg-ai summary");
    await click(rg("ai"));
    const template = await page.evaluate(() => navigator.clipboard.readText());
    assert.doesNotMatch(template, /Brightline|Jade|NB-140|2645|example.test/);
    await fill(
      rg("answer"),
      lead
        ? "Hello [CUSTOMER], can I help with [TOPIC]?"
        : "Hi [CUSTOMER], please confirm [AMOUNT] for [INVOICE] due [DUE].",
    );
    await click(rg("apply"));
    assert.match(await val(rg("message")), lead ? /Hello Jade/ : /Hi Brightline/);
    await saved();
    await click(area + ".reg-ai summary");
    await fit(id);
    const csv = await getFile(rg("export"));
    assert.match(csv, lead ? /Jade/ : /NB-140/);
    await openAI(id);
  }
  await tab("enquiry");
  const en = (k) => "#tool-enquiry [data-enq=" + k + "]";
  await fill(
    en("source"),
    "Hi, I need 3 videos edited with subtitles for a client launch. I am in Stellenbosch. Could you quote? Thanks, Sipho",
  );
  await click("#tool-enquiry .enq-ai summary");
  await click(en("prompt"));
  assert.doesNotMatch(
    await page.evaluate(() => navigator.clipboard.readText()),
    /Sipho|Stellenbosch|Northbank/,
  );
  await fill(
    en("json"),
    JSON.stringify({
      customer: "Sipho",
      area: "Stellenbosch",
      item: "3 videos edited with subtitles",
      problem: null,
      availability: null,
    }),
  );
  await click(en("import"));
  assert.equal(await val("#tool-enquiry [data-card=area]"), "Stellenbosch");
  await click("#tool-enquiry .enq-ai summary");
  await fill("#tool-enquiry [data-card=item]", "3 videos edited with subtitles");
  await click(en("save"));
  await saved();
  await fit("enquiry");
  assert.match(await getFile(en("export")), /videos edited/);
  await openAI("enquiry");
  await tab("receipts");
  const r = "#tool-receipts ";
  await fill(
    r + "[data-text]",
    "CAMERA DEPOT\nReceipt AB-5912\n18/06/2026\nSubtotal R200.00\nVAT R30.00\nTotal R230.00",
  );
  await at(r + "[name=category]").selectOption({ label: "Equipment" });
  await click(r + ".rc-ai summary");
  await click(r + "[data-prompt]");
  assert.doesNotMatch(await page.evaluate(() => navigator.clipboard.readText()), /CAMERA|230|5912/i);
  await at(r + "[data-amounts]").check();
  await click(r + "[data-prompt]");
  const amounts = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(amounts, /230/);
  assert.doesNotMatch(amounts, /CAMERA|5912/i);
  await click(r + ".rc-ai summary");
  await click(r + "[data-add]");
  await at(r + "[data-edit]")
    .first()
    .waitFor();
  await saved();
  await fit("receipts");
  await at(r + "[data-list]").screenshot({
    path: "review/business-expenses.png",
    style: "#toast{display:none!important}",
  });
  assert.match(await getFile(r + "[data-export]"), /Equipment/);
  await openAI("receipts");
  await saved();
  const json = await getFile("[data-biz=backup]");
  const data = readBackup(json);
  writeFileSync("review/Northbank-Studio-Example.json", json);
  assert.equal(Object.keys(data.tools).length, 5);
  assert.doesNotMatch(json, /Subtotal R200/);
  console.log("All five tools completed. Backup bytes", Buffer.byteLength(json));

  await page.reload();
  await saved();
  assert.match(await at(r + "[data-sum]").innerText(), /230/);
  assert.equal(await val(r + "[data-text]"), "");
  await tab("leads");
  assert.match(await val("#tool-leads [data-reg=message]"), /Hello Jade/);
  await tab("invoice");
  assert.match(await val("#tool-invoice [data-reg=message]"), /Hi Brightline/);
  await tab("enquiry");
  assert.match(await val(en("source")), /Sipho/);
  await at(en("history") + " [data-open]")
    .first()
    .waitFor();
  await tab("quote");
  assert.equal(await val(q + "[name=customer]"), "Harbour Films");
  await click(q + "[data-view]");
  await total();
  await click("[data-biz=demo]");
  await at("#end-case").waitFor();
  assert.doesNotMatch(await at("body").innerText(), /Northbank|Brightline/);
  await click("#end-case");
  await saved();
  await total();
  console.log("Reload, drafts, saved quote, demo isolation passed");
  const manage = "[data-biz=manage]";
  await click(manage);
  await click("[data-new-profile]");
  await fill(name, "Second business");
  await at("#business-form [name=industry]").selectOption("trades");
  await click(submit);
  await saved();
  assert.equal(await at(".biz-identity h1").innerText(), "Second business");
  assert.equal(await val(q + "[name=customer]"), "");
  assert.equal(await at(q + "[data-view]").count(), 0);
  await tab("leads");
  assert.doesNotMatch(await at("body").innerText(), /Jade/);
  await click(manage);
  await click("[data-switch-profile]");
  await checkPage("profile picker");
  const restore = async (text) =>
    at("[data-backup-file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    });
  await restore(json.replace('"expenses":[', '"expenses":[null,'));
  await at("[data-access-error]").waitFor();
  assert.equal(await at("[data-profile-id]").count(), 2);
  await restore(json);
  await fill(name, "Studio copy");
  await click(submit);
  await saved();
  assert.equal(await at(".biz-identity h1").innerText(), "Studio copy");
  assert.match(await val("#tool-leads [data-reg=message]"), /Hello Jade/);
  await tab("quote");
  await click(q + "[data-view]");
  await total();
  assert.equal(await at(q + ".q-logo").count(), 0);
  await tab("receipts");
  await click(r + "[data-edit]");
  assert.equal(await val(r + "[name=reference]"), "AB-5912");
  await at(r + "[name=category]").selectOption({ label: "Production" });
  await click(r + "[data-add]");
  await saved();
  assert.match(await getFile(r + "[data-export]"), /Production/);
  for (const id of ["invoice", "leads"]) {
    await tab(id);
    const k = (x) => "#tool-" + id + " [data-reg=" + x + "]";
    await click(k("import"));
    await fill(
      k("csv"),
      id === "invoice"
        ? "invoice_no,client,amount,due_date,status,email\nCX-9,Kay,1250," + age + ",unpaid,kay@example.test"
        : "name,enquiry,email,last_contact,status\nRobin,Video,robin@example.test," + age + ",open",
    );
    await click(k("load"));
    await at(k("csv")).waitFor({ state: "hidden" });
    await saved();
    assert.match(await getFile(k("export")), id === "invoice" ? /CX-9/ : /Robin/);
  }
  const copy = readBackup(await getFile("[data-biz=backup]"));
  assert.equal(copy.tools.invoice.records.length, 2);
  assert.equal(copy.tools.leads.records.length, 2);
  await click(manage);
  await click("[data-forget]");
  await fill("#confirm-business", "Studio copy");
  await click("#confirm-forget");
  await click("#business-start");
  await at("[data-profile-id]").first().waitFor();
  assert.equal(await at("[data-profile-id]").count(), 2);
  await at("[data-profile-id]").filter({ hasText: studio }).click();
  await saved();
  await tab("receipts");
  assert.match(await getFile(r + "[data-export]"), /Equipment/);
  console.log(
    "Business isolation, invalid backup, restore as copy, CSV append, expense editing and deletion passed",
  );
  await tab("invoice");
  const other = await context.newPage();
  monitor(other);
  await other.goto(url + "?business=1#invoice");
  await other.locator("[data-profile-id]").filter({ hasText: studio }).click();
  await saved(other);
  const msg = "#tool-invoice [data-reg=message]";
  await fill(msg, "First writer draft");
  await saved();
  await other.locator(msg).fill("Second writer draft");
  await other.locator("#biz-warning").waitFor();
  assert.match(await other.locator("#biz-warning").innerText(), /another tab/);
  const dl = other.waitForEvent("download");
  await other.locator("[data-biz=backup]").click();
  const backup2 = readFileSync(await (await dl).path(), "utf8");
  assert.match(backup2, /Second writer draft/);
  readBackup(backup2);
  await other.locator(manage).click();
  other.once("dialog", (d) => d.accept());
  await other.locator("[data-switch-profile]").click();
  await other.locator("[data-profile-id]").filter({ hasText: studio }).click();
  await saved(other);
  assert.equal(await other.locator(msg).inputValue(), "First writer draft");
  await other.close();
  console.log("Two-tab conflict detection and recovery passed");
  await click(manage);
  await click("[data-edit-profile]");
  await at("#business-form [name=industry]").selectOption("retail");
  assert.doesNotMatch(await val("#business-form [name=services]"), /editing/);
  await fill("#business-form [name=services]", "Custom service description");
  await at("#business-form [name=industry]").selectOption("creative");
  assert.equal(await val("#business-form [name=services]"), "Custom service description");
  await click(submit);
  await saved();
  assert.equal(await val(msg), "First writer draft");
  await click(manage);
  await click("[data-leave]");
  await at("#business-start").waitFor();
  await shot("home");
  await page.setViewportSize({ width: 390, height: 844 });
  await context.setOffline(true);
  await page.goto(pathToFileURL(resolve("dist/packs/cogniz-playground.html")).href + "#quote");
  await click("#business-start");
  await fill(name, "Offline workspace");
  await at("#business-form [name=storage][value=session]").check();
  await click(submit);
  await page.getByText("This session only", { exact: true }).first().waitFor();
  await fill(q + "[name=customer]", "OfflineCustomer");
  assert.match(await getFile("[data-biz=backup]"), /OfflineCustomer/);
  await click(manage);
  await click("[data-keep]");
  await saved();
  await page.reload();
  await saved();
  assert.equal(await val(q + "[name=customer]"), "OfflineCustomer");
  for (const id of ["quote", "invoice", "leads", "receipts", "enquiry"]) {
    await tab(id);
    for (const width of [320, 390, 860]) {
      await page.setViewportSize({ width, height: 830 });
      const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (w > 1) bad.push(["offline " + id, width, w]);
    }
  }
  console.log("Offline session, private backup, local save, reload and narrow screens passed");
  assert.deepEqual(bad, []);
  assert.deepEqual(errors, []);
  writeFileSync(
    "review/business-results.json",
    JSON.stringify(
      {
        completed: new Date().toISOString(),
        browser: browser.version(),
        tools: Object.keys(data.tools),
        checks: [
          "local profile and logo",
          "manual and AI quote totals",
          "invoice and lead forms, editable drafts, protected AI placeholders",
          "enquiry JSON import and review",
          "receipt opt-in and export",
          "print layout",
          "workspace persistence and isolation",
          "backup validation, copy, edit, delete",
          "CSV imports",
          "multi-tab recovery",
          "profile editing",
          "offline session and saved file",
          "narrow layouts and accessibility",
        ],
        errors,
        issues: bad,
      },
      null,
      2,
    ),
  );
} catch (e) {
  console.error((await at("body").innerText()).slice(-1250));
  await page.screenshot({ path: "review/business-fail.png" });
  throw e;
} finally {
  await browser.close();
}
