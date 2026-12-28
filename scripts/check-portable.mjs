import { chromium } from "playwright";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { guide } from "../guide.js";
const channel = process.env.BROWSER || "msedge";
const browser = await chromium.launch({ channel, headless: true });

async function checkPractice(page, id, file) {
  await page.waitForSelector("#practice-tip");
  const url = new URL(page.url());
  assert.equal(url.searchParams.get("practice"), id);
  assert.equal(url.hash, "#" + id);
  url.search = url.hash = "";
  assert.equal(url.href, file);
  assert.equal(await page.getAttribute("#tab-" + id, "aria-selected"), "true");
  const tool = page.locator("#tool-" + id);
  await tool.locator(".panel").first().waitFor();
  if (id === "quote") {
    assert.equal(await tool.locator("[name=customer]").inputValue(), "Lerato Jacobs");
    assert.equal(await tool.locator("[name=mode]").inputValue(), "ai");
    await tool
      .getByRole("textbox", { name: "AI reply" })
      .fill('{"items":[{"code":"DRAIN","qty":1},{"code":"TAPW","qty":1}],"site_visit":false}');
    await tool.getByRole("button", { name: "Generate quote" }).click();
    assert.equal(await tool.locator(".q-total strong").innerText(), "R2,012.50");
    assert.equal(await tool.locator("[data-error]").isVisible(), false);
  } else if (id === "enquiry") {
    assert.equal(await tool.locator("[data-enq=sample]").inputValue(), "af");
    await tool.locator("[data-enq=json]").fill(
      JSON.stringify({
        customer: "Johan",
        area: "Paarl",
        item: "Bosch yskas",
        problem: "maak 'n harde geraas en word nie meer koud nie",
        availability: null,
      }),
    );
    await tool.getByRole("button", { name: "Import for review" }).click();
    assert.equal(await tool.locator("[data-enq=error]").isVisible(), false);
    assert.equal(await tool.locator("[data-enq=json]").inputValue(), "");
    assert.equal(await tool.locator("[data-card=area]").inputValue(), "Paarl");
    assert.equal(await tool.locator("[data-card=availability]").inputValue(), "");
    assert.match(await tool.locator("[data-enq=reply]").inputValue(), /Wanneer/);
  } else if (id === "invoice") {
    assert.match(await tool.locator("[data-reg=label]").innerText(), /Example · 5/);
    assert.match(await tool.locator("[data-reg=preview]").innerText(), /F102/);
    await tool.getByRole("button", { name: "Payment just arrived" }).click();
    assert.equal(await tool.locator("[data-reg=ready]").innerText(), "0 drafts ready");
  } else if (id === "leads") {
    assert.match(await tool.locator("[data-reg=label]").innerText(), /Example · 7/);
    assert.equal(await tool.locator("[data-reg=ready]").innerText(), "2 drafts ready");
  } else if (id === "receipts") {
    assert.equal(await tool.locator("[name=total]").inputValue(), "460.00");
    assert.equal(await tool.locator("[name=vat]").inputValue(), "60.00");
  }
}

try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1366, height: 768 } });
  context.setDefaultTimeout(18000);
  const errors = [];
  context.on("request", (r) => {
    if (r.url().startsWith("http")) errors.push(r.url());
  });
  context.on("weberror", (e) => errors.push(e.error().message));
  const p = await context.newPage();
  const file = pathToFileURL(resolve("dist/packs/cogniz-playground.html")).href;
  await p.goto(file);
  for (const id of Object.keys(guide)) {
    await p.click("#tab-" + id);
    await p.waitForSelector("#tool-" + id + " .panel");
    if (id === "quote") await p.fill("#tool-quote [name=customer]", "My unfinished quote");
    await p.click("#guide-top");
    await p.click("[data-verify]");
    const [download] = await Promise.all([p.waitForEvent("download"), p.click("#prompt-save")]);
    assert.equal(readFileSync(await download.path(), "utf8"), guide[id].verify);
    const [practice] = await Promise.all([context.waitForEvent("page"), p.click("#practice-link")]);
    try {
      await checkPractice(practice, id, file);
    } finally {
      await practice.close();
    }
    await p.keyboard.press("Escape");
    assert.equal(await p.inputValue("#tool-quote [name=customer]"), "My unfinished quote");
    if (id === "invoice") assert.equal(await p.innerText("#tool-invoice [data-reg=ready]"), "1 draft ready");
  }
  await p.click("#tab-receipts");
  const buffer = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 850;
    c.height = 430;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = "bold 40px Consolas,monospace";
    ctx.fillStyle = "#000";
    [
      "CAPE OFFICE",
      "RECEIPT 83746",
      "18/12/2026",
      "Subtotal R 1000.00",
      "VAT 15% R 150.00",
      "TOTAL INCL VAT R 1150.00",
    ].forEach((line, index) => ctx.fillText(line, 40, 55 + index * 65));
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  const receipt = p.locator("#tool-receipts");
  await receipt
    .locator("[data-file]")
    .setInputFiles({ name: "check.jpg", mimeType: "image/jpeg", buffer: Buffer.from(buffer, "base64") });
  await receipt.locator("[data-text]:enabled").waitFor({ timeout: 65000 });
  console.log(await receipt.locator("[data-text]").inputValue());
  assert.equal(await receipt.locator("[name=total]").inputValue(), "1150.00");
  assert.equal(await receipt.locator("[name=vat]").inputValue(), "150.00");
  assert.deepEqual(errors, []);
  mkdirSync("review", { recursive: true });
  await p.screenshot({ path: "review/portable-offline.png" });
  writeFileSync(
    "review/portable-results.json",
    JSON.stringify(
      {
        channel,
        version: browser.version(),
        tests: [
          "5 tabs",
          "5 AI prompt .txt downloads",
          "5 offline practice links open the right tool in a separate tab",
          "Original customer edit and invoice state preserved",
          "AI quote and Afrikaans job card imports from fictional replies",
          "offline inclusive VAT JPEG",
        ],
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    channel,
    "passed five tabs, five saved AI checks, isolated practice, two imports and offline JPEG",
  );
} finally {
  await browser.close();
}
