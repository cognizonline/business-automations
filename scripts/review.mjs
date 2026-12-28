import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import { catalog } from "../catalog.js";
import { coach, guide } from "../guide.js";

const ids = Object.keys(catalog);
const url = "http://127.0.0.1:" + (process.env.PORT || 9520) + "/";
const chrome = await chromium.launch({ channel: process.env.BROWSER || "chrome", headless: true });
const report = {
  checked: new Date().toISOString(),
  screens: [],
  packs: [],
  checks: [],
  violations: [],
  errors: [],
  blocked: [],
};
const folder = mkdtempSync(join(tmpdir(), "cogniz-pack-test-"));
mkdirSync("review", { recursive: true });
async function openPage(width = 1440, location = url) {
  const p = await chrome.newPage({ viewport: { width, height: 960 } });
  p.setDefaultTimeout(16000);
  if (location.startsWith("file:")) await p.context().setOffline(true);
  p.on("pageerror", (e) => report.errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) report.errors.push(r.url() + " " + r.status());
  });
  await p.route("**/*", (route) => {
    const req = route.request();
    if (req.method() === "GET" && (req.url().startsWith(url) || req.url().startsWith("file:")))
      return route.continue();
    report.blocked.push(req.url());
    return route.abort();
  });
  await p.goto(location);
  await p.evaluate(() => document.fonts.ready);
  return p;
}
async function capture(p, key) {
  const name = key + "-" + p.viewportSize().width + ".png";
  await p.screenshot({ path: "review/" + name, fullPage: !(await p.locator("dialog[open]").count()) });
  report.screens.push(name);
}
async function audit(p, key) {
  const results = await p.evaluate(async () => {
    const errors = (await axe.run()).violations.map((v) => [v.id, v.nodes[0]?.target]);
    return { errors, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  if (results.errors.length) report.violations.push([key, p.viewportSize().width, results.errors]);
  assert.ok(
    results.overflow <= 1,
    key + " overflow of " + results.overflow + "px at " + p.viewportSize().width,
  );
}
async function tour(width) {
  const p = await openPage(width);
  await p.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  for (const id of ids) {
    await p.locator("#tab-" + id).click();
    await p
      .locator("#tool-" + id + " .panel")
      .first()
      .waitFor();
    await audit(p, id);
    assert.match(await p.getAttribute(".member-link", "href"), /utm_content=.*#price/);
    assert.match(await p.getAttribute(".course .btn", "href"), new RegExp(catalog[id].course));
    if ([1440, 390].includes(width)) await capture(p, id);
  }
  if ([1440, 390].includes(width)) {
    if (width < 851) await p.click("#menu");
    await p.click("#packs");
    await audit(p, "downloads");
    await capture(p, "downloads");
    await p.click('[data-skill="invoice"]');
    await audit(p, "guide");
    await capture(p, "ai-guide");
    await p.click("#raw-skill summary");
    assert.match(await p.innerText("dialog pre"), /name: invoice/);
    await p.keyboard.press("Escape");
    await p.click("[data-time]");
    for (const [j, n] of ["12", "15", "5"].entries()) await p.locator("dialog input").nth(j).fill(n);
    assert.match(await p.innerText("#estimate"), /^8 hours saved/);
    await p.keyboard.press("Escape");
    await p.locator("#tab-leads").press("ArrowRight");
    await p.locator("#tool-quote").waitFor();
  }
  await p.close();
  console.log("Layouts and accessibility", width);
}
async function playground(width) {
  const p = await openPage(width);
  const q = p.locator("#tool-quote");
  await q.locator("[name=customer]").fill("My saved customer");
  assert.equal(await q.locator("[data-print]").isDisabled(), true);
  await p.click("#try-it");
  await q.locator("select[name=example]").selectOption("2");
  assert.equal(await q.locator("[data-print]").isDisabled(), true);
  assert.match(await q.innerText("[data-paper]"), /Partial estimate/);
  await p.click("#next-case");
  const inv = p.locator("#tool-invoice");
  await inv.locator("[data-reg=extra]").waitFor();
  assert.match(await inv.innerText("[data-reg=summary]"), /R3,200/);
  await capture(p, "challenge");
  await inv.locator("[data-reg=extra]").click();
  assert.match(await inv.innerText("[data-reg=summary]"), /R0/);
  await p.click("#next-case");
  await p.selectOption("[data-enq=sample]", "af");
  assert.match(await p.inputValue("[data-enq=reply]"), /Wanneer/);
  await p.click("#next-case");
  await p.click("[data-add]");
  await p.click("[data-example]");
  assert.equal(await p.isDisabled("[data-add]"), true);
  await p.click("#next-case");
  await p.locator("#tool-leads .reg-entry").filter({ hasText: "Duplicate" }).click();
  assert.match(await p.innerText("#lesson"), /5 of 5 solved/);
  await capture(p, "solved");
  await p.click("#end-case");
  await p.click("#tab-receipts");
  await p.waitForSelector("#tool-receipts .panel");
  assert.equal(await p.locator("#tool-receipts [data-list]").isVisible(), false);
  await p.click("#tab-quote");
  await q.waitFor();
  assert.equal(await q.locator("[name=customer]").inputValue(), "My saved customer");
  await q.locator(".q-build").click();
  assert.match(await q.innerText("[data-paper]"), /R2,012.50/);
  await q.locator("[name=mode]").selectOption("ai");
  await q.locator("[name=ai]").fill('{"items":[{"code":"DRAIN","price":1,"qty":1}],"site_visit":false}');
  await q.locator(".q-build").click();
  assert.match(await q.innerText("[data-paper]"), /R1,610.00/);
  await q.locator("[name=ai]").fill('```json\n{"items":[{"code":"DRAIN","qty":1}],"site_visit":true}\n```');
  await q.locator(".q-build").click();
  await q.locator(".q-edit").click();
  await q.locator(".q-build").click();
  assert.equal(await q.locator("[data-print]").isDisabled(), true);
  assert.equal(await q.locator("[data-copy]").isDisabled(), true);
  await q.locator("[name=verified]").check();
  await q.locator(".q-build").click();
  assert.equal(await q.locator("[data-print]").isEnabled(), true);
  await q.locator("[data-settings]").click();
  await q.locator("[name=vat]").fill("0");
  await q.locator("[name=rates]").setInputFiles({
    name: "services.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("code,item,unit,price\nBOOK,Bookkeeping,hour,500.50"),
  });
  await q.locator("[name=qty-BOOK]").fill("1.5");
  await q.locator("[name=business]").fill("Cogniz example");
  await q.locator("[name=terms]").fill("First consultation only.");
  await q.locator(".q-build").click();
  assert.match(await q.innerText("[data-paper]"), /R750.75/);
  await p.click("#tab-invoice");
  await inv.locator("[data-reg=import]").click();
  await inv
    .locator("[data-reg=csv]")
    .fill("invoice_no,client,amount,due_date,status\nX1,Demo,2300,2025-01-01,unpaid");
  await inv.locator("[data-reg=load]").click();
  assert.match(await inv.innerText("[data-reg=summary]"), /R2,300/);
  await inv.locator("[data-reg=sent]").click();
  await inv.locator("[data-reg=undo]").click();
  await inv.locator("[data-reg=message]").waitFor();
  await p.click("#tab-leads");
  const leads = p.locator("#tool-leads");
  const days = leads.locator("[data-reg=days]");
  await days.fill("7");
  assert.match(await leads.innerText("[data-reg=ready]"), /1 draft ready/);
  assert.equal(await days.evaluate((el) => el === document.activeElement), true);
  await days.fill("0");
  await days.blur();
  assert.equal(await days.inputValue(), "7");
  await days.fill("3");
  assert.match(await leads.innerText("[data-reg=ready]"), /2 drafts ready/);
  await p.close();
  console.log(
    "Five challenges, work isolation, rate card, manual & AI quote, invoice import, lead filter",
    width,
  );
  report.checks.push("Interactive checks at " + width);
}
async function packs() {
  const p = await openPage();
  await p.click("#packs");
  for (const [j, id] of ids.entries()) {
    const [dl] = await Promise.all([
      p.waitForEvent("download"),
      p.locator("dialog .pack a[download]").nth(j).click(),
    ]);
    assert.equal(dl.suggestedFilename(), "cogniz-" + id + ".zip");
    const files = unzipSync(readFileSync(await dl.path()));
    const root = join(folder, id);
    for (const [path, data] of Object.entries(files)) {
      assert.ok(!path.includes("..") && /^[a-zA-Z0-9.\-_/]+$/.test(path) && !path.startsWith("/"));
      const out = join(root, path);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, data);
    }
    assert.ok(files["skills/" + id + "/SKILL.md"] && files["START-HERE.md"]);
    assert.ok(files["START-HERE.txt"]);
    const licence = readFileSync("LICENSE", "utf8");
    assert.equal(Buffer.from(files["assets/cogniz-license.txt"]).toString(), licence);
    assert.ok(Buffer.from(files["index.html"]).toString().includes(licence));
    assert.equal(Buffer.from(files["ASK-MY-AI.txt"]).toString(), coach(id));
    assert.equal(Buffer.from(files["TRY-THIS-EXAMPLE.txt"]).toString(), guide[id].verify);
    assert.equal(
      Buffer.from(files["index.html"]).toString().includes("window.cognizOfflineOCR="),
      id === "receipts",
    );
    execFileSync(process.execPath, ["--test"], { cwd: root, env: { ...process.env, COGNIZ_OCR_URL: "" } });
    const local = await openPage(1160, pathToFileURL(resolve(root, "index.html")).href);
    await local
      .locator("#tool-" + id + " .panel")
      .first()
      .waitFor();
    assert.equal(await local.locator("[role=tabpanel]").count(), 0);
    await local.click("[data-use]");
    await local.click("[data-verify]");
    assert.equal(await local.inputValue("#ai-choice textarea"), guide[id].verify);
    const [practice] = await Promise.all([
      local.context().waitForEvent("page"),
      local.click("#practice-link"),
    ]);
    await practice.waitForSelector("#practice-tip");
    assert.match(await practice.innerText("#practice-tip"), /Practice copy/);
    assert.equal(await practice.locator("[role=tab]").count(), 0);
    if (id === "quote" || id === "enquiry") {
      await practice.click("#go-to-answer");
      assert.ok(
        await practice
          .locator(id === "quote" ? "[name=ai]" : "[data-enq=json]")
          .evaluate((el) => el === document.activeElement),
      );
    }
    await practice.close();
    await local.click("#raw-skill summary");
    assert.match(await local.innerText("dialog pre"), new RegExp("name: " + id));
    await local.keyboard.press("Escape");
    if (id === "receipts") await checkScan(local);
    if (id === "invoice") {
      await local.click("[data-reg=import]");
      await local.fill(
        "[data-reg=csv]",
        "invoice_no,client,amount,status,due_date,paid_amount,balance,disputed\nA,First,5400,unpaid,2025-01-01,5000,400,N\nB,Second,4300.90,unpaid,2025-01-01,0,4300.90,Y\nC,Third,4500,unpaid,2025-01-01,0,4500,no",
      );
      await local.click("[data-reg=load]");
      assert.match(await local.innerText("[data-reg=summary]"), /R4,500/);
      assert.match(await local.innerText("[data-reg=ready]"), /1 draft ready/);
      await local.click("[data-reg=sent]");
      const [out] = await Promise.all([local.waitForEvent("download"), local.click("[data-reg=export]")]);
      const csv = readFileSync(await out.path(), "utf8");
      await local.click("[data-reg=import]");
      await local.fill("[data-reg=csv]", csv);
      await local.click("[data-reg=load]");
      assert.match(await local.innerText("[data-reg=ready]"), /0 drafts ready/);
      report.checks.push("Partial payment and dispute excluded, reminder preserved on CSV reimport");
    }
    if (id === "leads") {
      await local.click("[data-reg=import]");
      await local.fill(
        "[data-reg=csv]",
        "name,email,last_contact,status,unsubscribed\nFirst,conflict@example.com,2025-01-01,open,yes\nAlso first,conflict@example.com,2025-01-04,open,no",
      );
      await local.click("[data-reg=load]");
      assert.match(await local.innerText("[data-reg=ready]"), /0 drafts ready/);
      report.checks.push("Opt-out across duplicate leads blocked");
    }
    await local.click("#business-start");
    await local.fill("#business-form [name=name]", "Offline " + id);
    await local.selectOption("#business-form [name=industry]", "retail");
    await local.check("#business-form [name=storage][value=session]");
    await local.click("#business-form button[type=submit]");
    await local.locator(".biz-identity h1").waitFor();
    assert.equal(await local.innerText(".biz-identity h1"), "Offline " + id);
    await local.click("[data-biz=ai]");
    assert.match(await local.inputValue("#biz-prompt"), /retail/i);
    await local.click("[data-close]");
    await local.click("[data-biz=demo]");
    await local.click("#business-start");
    assert.equal(await local.innerText(".biz-identity h1"), "Offline " + id);
    await local.close();
    console.log("ZIP download, offline business profile, browser and module tests passed", id);
    report.packs.push(id);
  }
  const [all] = await Promise.all([p.waitForEvent("download"), p.locator("dialog [data-all]").click()]);
  assert.equal(all.suggestedFilename(), "cogniz-playground.html");
  const one = join(folder, "Downloaded tools with spaces.html");
  await all.saveAs(one);
  const offline = await openPage(390, pathToFileURL(one).href);
  await offline.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  assert.equal(await offline.locator('[data-all], #packs, a[href^="packs/"]').count(), 0);
  assert.equal(
    await offline.evaluate(() => Array.from(document.images).every((el) => el.naturalWidth > 0)),
    true,
  );
  for (const id of ids) {
    await offline.click("#tab-" + id);
    await offline
      .locator("#tool-" + id + " .panel")
      .first()
      .waitFor();
    await offline.click("#guide-top");
    assert.equal(await offline.inputValue("#ai-choice textarea"), coach(id));
    await offline.click("[data-verify]");
    assert.equal(await offline.inputValue("#ai-choice textarea"), guide[id].verify);
    await offline.keyboard.press("Escape");
    if (id === "quote") {
      await offline.selectOption("[name=mode]", "ai");
      await offline.fill(
        "[name=ai]",
        '{"items":[{"code":"DRAIN","qty":1},{"code":"TAPW","qty":1}],"site_visit":false}',
      );
      await offline.click(".q-build");
      assert.match(await offline.innerText("[data-paper]"), /R2,012.50/);
    }
    if (id === "receipts") await checkScan(offline);
    if (id === "enquiry") {
      await offline.selectOption("[data-enq=sample]", "af");
      await offline.locator("summary").filter({ hasText: "Import a card" }).click();
      await offline.fill(
        "[data-enq=json]",
        '```json\n{"customer":"Johan","area":"Paarl","item":"Bosch yskas","problem":"maak \'n harde geraas en word nie meer koud nie","availability":null}\n```',
      );
      await offline.click("[data-enq=import]");
      assert.equal(await offline.locator("[data-enq=error]").isVisible(), false);
      assert.equal(await offline.inputValue("[data-card=area]"), "Paarl");
    }
  }
  await offline.close();
  await p.close();
  report.checks.push("All-in-one HTML, five AI guides and five sample prompts verified offline");
}
async function checkScan(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 430;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 800, 430);
    ctx.fillStyle = "black";
    ctx.font = "bold 40px Consolas, monospace";
    [
      "CAPE FOODS",
      "RECEIPT 83746",
      "18/12/2026",
      "Subtotal      R 200.00",
      "VAT 15%       R  30.00",
      "TOTAL         R 230.00",
    ].forEach((line, i) => ctx.fillText(line, 40, 62 + 64 * i));
    return canvas.toDataURL().split(",")[1];
  });
  const area = page.locator("#tool-receipts");
  const file = area.locator("[data-file]");
  await file.setInputFiles({ name: "test.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await area.locator("[data-text]:enabled").waitFor({ timeout: 65000 });
  assert.equal(await area.locator("[name=total]").inputValue(), "230.00");
  assert.equal(await area.locator("[name=vat]").inputValue(), "30.00");
  await area.locator("[name=supplier]").fill("Retain edits");
  await file.setInputFiles({ name: "empty.png", mimeType: "image/png", buffer: Buffer.from("broken") });
  await area.locator("[data-fault]").waitFor();
  assert.equal(await area.locator("[name=supplier]").inputValue(), "Retain edits");
  assert.equal(await area.locator("[name=total]").inputValue(), "230.00");
  report.checks.push("Offline PNG and unreadable file recovery at " + page.viewportSize().width);
}
async function landing(width) {
  const page = await openPage(width, url + "challenge/?utm_source=tiktok");
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  await page.waitForSelector("#find-payment");
  await audit(page, "challenge-start");
  assert.equal(await page.getAttribute("#tab-invoice", "aria-selected"), "true");
  assert.match(await page.innerText("#tool-invoice [data-reg=summary]"), /R18,700/);
  assert.equal(
    await page.locator("footer .github-link").getAttribute("href"),
    "https://github.com/cognizonline/business-automations",
  );
  assert.equal(
    await page.locator("#bridge a[download]").evaluate((a) => a.href),
    url + "packs/cogniz-invoice.zip",
  );
  assert.equal(
    await page.locator("link[rel=canonical]").getAttribute("href"),
    "https://cognizonline.github.io/business-automations/challenge/",
  );
  if (width === 390) await capture(page, "direct-challenge");
  await page.click("#find-payment");
  assert.equal(
    await page.locator("#tool-invoice [data-reg=extra]").evaluate((el) => el === document.activeElement),
    true,
  );
  await page.click("#tool-invoice [data-reg=extra]");
  assert.match(await page.innerText("#lesson"), /1 of 5/);
  await page.click("#next-case");
  await page.waitForSelector("#tool-enquiry .panel");
  await page.click("#guide-top");
  assert.equal(await page.locator("#practice-link").getAttribute("href"), url + "?walk=enquiry#enquiry");
  await page.keyboard.press("Escape");
  await page.click("#end-case");
  await page.reload();
  await page.waitForSelector("#tool-enquiry .panel");
  assert.equal(await page.locator("#lesson").isVisible(), false);
  await page.close();
  report.checks.push(
    "Public invoice challenge, correct download path, practice isolation and exit at " + width,
  );
}
try {
  for (const path of ["playground", "challenge"]) {
    const page = await openPage(1200, url + (path === "challenge" ? "challenge/" : ""));
    await page.waitForSelector(".panel");
    await page.setViewportSize({ width: 1200, height: 630 });
    await page.screenshot({ path: "review/" + path + "-preview.png" });
    await page.close();
  }
  for (const width of [390, 320, 860, 1440]) await landing(width);
  for (const width of [1440, 390, 320, 860]) await tour(width);
  for (const width of [1440, 390]) await playground(width);
  for (const width of [1440, 390, 320, 860]) {
    const tab = await openPage(width, url + "?practice=quote#quote");
    await tab.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    for (const id of ids) {
      await tab.click("#tab-" + id);
      await tab
        .locator("#tool-" + id + " .panel")
        .first()
        .waitFor();
      await tab.getByText("Practice copy · " + catalog[id].name, { exact: true }).waitFor();
      await audit(tab, "practice-" + id);
      if ([1440, 390].includes(width) && ["quote", "enquiry"].includes(id))
        await capture(tab, "practice-" + id);
      if (id === "quote" || id === "enquiry") {
        await tab.click("#go-to-answer");
        const box = tab.locator(id === "quote" ? "[name=ai]" : "[data-enq=json]");
        assert.ok(await box.evaluate((el) => el === document.activeElement));
        await box.fill(guide[id].verify);
        await tab.click(id === "quote" ? ".q-build" : "[data-enq=import]");
        assert.match(
          await tab.innerText(id === "quote" ? "[data-error]" : "[data-enq=error]"),
          /AI’s answer/,
        );
        const active = tab.locator("#tool-" + id);
        await active.locator("[data-compare] summary").click();
        await audit(tab, "no-clipboard-" + id);
        if (id === "quote") {
          await active.locator("[data-local-quote]").click();
          assert.equal(await active.locator(".q-total strong").innerText(), "R2,012.50");
          assert.equal(await active.locator("[name=mode]").inputValue(), "local");
          await active.locator("[name=mode]").selectOption("ai");
        } else {
          await active.locator("[data-enq=showCard]").click();
          assert.equal(await active.locator("[data-card=customer]").inputValue(), "Johan");
          assert.equal(await active.locator("[data-card=availability]").inputValue(), "");
        }
        assert.equal(await box.inputValue(), guide[id].verify);
      }
    }
    await tab.close();
    report.checks.push(
      "AI practice, field focus, stale clipboard warning and both no-paste routes at " + width,
    );
  }
  await packs();
  const p = await openPage(1440, url + "?challenge=1#invoice");
  await p.locator("#lesson").waitFor();
  await p.locator("#tool-invoice [data-reg=extra]").click();
  assert.match(await p.innerText("#lesson"), /1 of 5/);
  await p.close();
  const print = await openPage();
  await print.evaluate(() => {
    document.body.classList.add("printing-quote");
  });
  await print.emulateMedia({ media: "print" });
  assert.equal(await print.locator(".q-paper").isVisible(), true);
  assert.equal(await print.locator("header").isVisible(), false);
  await print.pdf({
    path: "review/sample-quote.pdf",
    format: "A4",
    printBackground: true,
    margin: { top: "16mm", bottom: "16mm", left: "16mm", right: "16mm" },
  });
  await print.close();
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.violations, []);
  assert.deepEqual(report.blocked, []);
  report.success = true;
  console.log("No page errors, external requests or automated accessibility violations.");
} finally {
  await chrome.close();
  writeFileSync(
    "review/" + (process.env.BROWSER === "msedge" ? "edge-results" : "results") + ".json",
    JSON.stringify(report, null, 2),
  );
}
