import { build } from "esbuild";
import { strToU8, zipSync } from "fflate";
import { readFileSync as read, writeFileSync as save, mkdirSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { catalog, url } from "../catalog.js";
import { guide, coach } from "../guide.js";
import { directions, aiSteps } from "../templates.js";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const text = (path) => read(path, "utf8");
const write = (path, data) => {
  mkdirSync(dirname(path), { recursive: true });
  save(path, data);
};
const ids = Object.keys(catalog),
  tools = {};
for (const id of ids)
  tools[id] = { module: await import("../tools/" + id + ".js"), skill: text("skills/" + id + "/SKILL.md") };
const font = "node_modules/@fontsource-variable/dm-sans/";
const base = {
  "assets/cogniz-license.txt": read("LICENSE"),
  "assets/mark.svg": read("assets/mark.svg"),
  "assets/sans.woff2": read(font + "files/dm-sans-latin-wght-normal.woff2"),
  "assets/dm-sans-license.txt": read(font + "LICENSE"),
  "assets/lucide-license.txt": read("node_modules/lucide-static/LICENSE"),
};
const ocr = Object.fromEntries(
  readdirSync("assets/ocr").map((n) => ["assets/ocr/" + n, read("assets/ocr/" + n)]),
);
// A disk-opened receipt tool cannot fetch a worker or a language model by URL.
// Supply both to the worker as values. Keep the vendor files unmodified.
// v6 needs the binary model for loading, but the string "eng" for initialization.
// Adapt only the loading message, ahead of the library's own listener.
const loader = `self.addEventListener("message",({data})=>{
  if(data.action==="loadLanguage"){
    data.payload.langs=[{code:"eng",data:Uint8Array.from(atob("${read("assets/ocr/eng.traineddata.gz").toString("base64")}"),c=>c.charCodeAt(0))}];
  }
});\n`;
const worker =
  loader + text("assets/ocr/tesseract-core-lstm.wasm.js") + "\n;\n" + text("assets/ocr/worker.min.js");
const ocrRuntime =
  text("assets/ocr/tesseract.min.js") +
  "\n;window.cognizOfflineOCR=" +
  JSON.stringify({
    worker,
  }) +
  ";\n";
ocr["assets/ocr/local.js"] = strToU8(ocrRuntime);
const dataURI = (path, type) => "data:" + type + ";base64," + read(path).toString("base64");
const mark = dataURI("assets/mark.svg", "image/svg+xml");
const illustration = dataURI("assets/workflow.png", "image/png");
const sans = dataURI(font + "files/dm-sans-latin-wght-normal.woff2", "font/woff2");
function portable(files, includeReceipt, allTools = false) {
  const src = Buffer.from(files["play.js"])
    .toString()
    .replaceAll("./assets/mark.svg", mark)
    .replaceAll("./assets/workflow.png", allTools ? illustration : "");
  const css = Buffer.from(files["play.css"]).toString().replaceAll("./assets/sans.woff2", sans);
  const notices = Object.entries(files)
    .filter(([path]) => path.endsWith(".txt"))
    .map(([path, data]) => path + "\n" + Buffer.from(data).toString())
    .join("\n\n");
  const code = ((includeReceipt ? ocrRuntime : "") + src).replace(/<\/script/gi, "<\\/script");
  return html
    .replace("<html ", "<html data-portable ")
    .replace("./assets/mark.svg", mark)
    .replace('<link rel="stylesheet" href="./play.css">', () => "<style>" + css + "</style>")
    .replace('<script defer src="./play.js"></script>', "")
    .replace(
      "</body>",
      () =>
        '<script type="text/plain" id="licences">' +
        notices.replace(/<\/script/gi, "<\\/script") +
        "</script><script>" +
        code +
        "\n</script></body>",
    );
}
const site = "https://cognizonline.github.io/business-automations/";
function publicPage(challenge = false) {
  const title = challenge
    ? "Which of these five invoices needs a reminder? | Cogniz"
    : "Five free business tools | Cogniz Automation Playground";
  const description = challenge
    ? "Try the R18,700 invoice challenge. Check who has paid, who needs a reminder and when to stop."
    : "Create quotes, check invoices, turn WhatsApp messages into job cards, read receipts and follow up leads. Use your own records or try the examples for free.";
  const address = site + (challenge ? "challenge/" : "");
  return html
    .replace(
      '<html lang="en-ZA">',
      challenge ? '<html lang="en-ZA" data-challenge="invoice">' : '<html lang="en-ZA">',
    )
    .replace(
      /<meta name="description"[\s\S]*?<\/title>/,
      `${challenge ? '<base href="../">' : ""}
<meta name="description" content="${description}">
<title>${title}</title>
<link rel="canonical" href="${address}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cogniz">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${address}">
<meta property="og:image" content="${site}assets/${challenge ? "challenge" : "playground"}-preview.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${challenge ? "Cogniz invoice challenge with a sample register and reminder draft" : "Cogniz playground showing the five tools and a sample quote"}">
<meta name="twitter:card" content="summary_large_image">`,
    );
}
const html = `<!DOCTYPE html>
<html lang="en-ZA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="description" content="Try five free Cogniz business tools. Prepare quotes, follow up invoices, handle enquiries, read receipts and find missed leads.">
<title>Business automation playground | Cogniz</title>
<link rel="icon" href="./assets/mark.svg">
<link rel="stylesheet" href="./play.css">
<script defer src="./play.js"></script>
</head>
<body>
<div id="app">Opening Cogniz… If this stays on screen, extract the ZIP first. Open index.html in a current desktop browser. For the standalone download, open cogniz-playground.html directly.</div>
<dialog aria-labelledby="modal-name"></dialog>
<div id="toast" role="status" hidden></div>
<noscript>Enable JavaScript for these offline business tools.</noscript>
</body></html>`;
async function bundle(keys) {
  const register = keys.some((x) => ["invoice", "leads"].includes(x));
  const src = [...(register ? ["register"] : []), ...keys];
  const literals = ["app.js", "catalog.js", "business.js", ...src.map((n) => "tools/" + n + ".js")]
    .map(text)
    .join("\n");
  const candidates = new Set(Array.from(literals.matchAll(/['"]([a-z][a-z0-9-]*)['"]/g), (m) => m[1]));
  const icons = {};
  for (const name of readdirSync("node_modules/lucide-static/icons")) {
    const id = name.replace(".svg", "");
    if (candidates.has(id) || id === "circle")
      icons[id] = text("node_modules/lucide-static/icons/" + name)
        .split(/<svg[^>]+>/)[1]
        .split("</svg>")[0]
        .trim();
  }
  const entry = `import {start} from './app.js';${keys.map((n) => `import {mount as ${n}} from './tools/${n}.js';`).join("")}
  start({${keys.map((n) => n + ":{mount:" + n + ",skill:" + JSON.stringify(tools[n].skill) + ",size:" + JSON.stringify(tools[n].size || "") + "}").join(",")}},${JSON.stringify(icons)})`;
  const result = await build({
    stdin: { contents: entry, resolveDir: resolve(".") },
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    target: "es2022",
  });
  const css = ["app.css", "business.css", ...src.map((n) => "tools/" + n + ".css")].map(text).join("\n");
  return {
    ...base,
    ...(keys.includes("receipts") ? ocr : {}),
    "index.html": strToU8(html),
    "play.js": result.outputFiles[0].contents,
    "play.css": strToU8(css),
  };
}
for (const id of ids) {
  const c = catalog[id],
    tool = tools[id],
    files = await bundle([id]);
  const add = (key, str) => (files[key] = strToU8(str));
  add("index.html", portable(files, id === "receipts"));
  // Only include the self-contained app plus notices, samples and testable source.
  for (const path of Object.keys(files))
    if (path !== "index.html" && !path.endsWith(".txt")) delete files[path];
  add("ASK-MY-AI.txt", coach(id));
  add("TRY-THIS-EXAMPLE.txt", guide[id].verify);
  add(
    "START-HERE.txt",
    `COGNIZ   /   ${c.name}

1. In Windows Downloads, right-click the ZIP and choose Extract All, then Extract.
   On Mac, double-click the ZIP in Finder. In the extracted folder double-click index.html.
   It works offline.
   No installation, terminal or AI account is needed. If you see code or a blank preview, open the file in a current desktop browser.

2. ${guide[id].start}

3. For your own records choose Use for my business. Choose an industry and check your settings.
   ${directions[id]}

4. Use My business to manage profiles. Save on this device stores records in this browser. Anyone using the same browser profile can open them. This session only loses its data when you refresh or leave. Download backup creates a readable JSON file. Keep it private. Restore backup opens a separate copy.

Want help from ChatGPT, Claude or another chat assistant?

Use Connect my AI for help with your business. ${aiSteps[id]}
For help with setup, copy ASK-MY-AI.txt into a new chat.
For a fictional exercise in demo mode, paste TRY-THIS-EXAMPLE.txt in a separate chat.
${guide[id].use}

Your browser does not send your work anywhere. Your chat service receives what you paste into it. Remove private details first. Save the result before closing or refreshing this tab.`,
  );
  add("skills/" + id + "/SKILL.md", tool.skill);
  if (tool.module.sampleCSV) add(id === "quote" ? "rates.csv" : "example.csv", tool.module.sampleCSV);
  if (tool.module.sampleText) add("example.txt", tool.module.sampleText);
  if (tool.module.sampleAf) add("voorbeeld.txt", tool.module.sampleAf);
  for (const file of [
    "shared.js",
    "tools/" + id + ".js",
    "tests/" + id + ".test.mjs",
    ...(["invoice", "leads"].includes(id) ? ["tools/register.js"] : []),
  ])
    files[file] = read(file);
  add(
    "package.json",
    JSON.stringify(
      { private: true, type: "module", scripts: { test: "node --test", start: "node serve.mjs --pack" } },
      null,
      2,
    ),
  );
  add("serve.mjs", text("scripts/serve.mjs"));
  add(
    "START-HERE.md",
    `# Cogniz • ${c.name}

${c.goal}

1. Extract this ZIP. Open index.html in a desktop browser. All work, including photo recognition for receipts, runs locally without installation.
2. ${guide[id].start}
3. ${guide[id].next}
4. Select **Use for my business** for a clean workspace. Choose whether to save locally. Download a private backup before changing browser or device. **Connect my AI** offers a prompt for your industry. Nothing is sent automatically.
${id === "quote" ? "\nUse My business → Edit profile to set your VAT and quote validity. Enter rates under Rates & settings or import your own CSV. The included rates.csv contains fictional plumbing prices. Keep the column order and unique uppercase codes. Use decimals without currency signs. CALL and EMRG have special meanings. If you change businesses, use manual item selection or the AI prompt.\n" : ""}
${id === "leads" || id === "invoice" ? "\nUse Import CSV → Blank CSV for the layout. Copy your records and use YYYY-MM-DD dates. Check the statuses and permission to contact. Keep the example file for demo mode.\n" : ""}
## Use with your AI

Paste ASK-MY-AI.txt into your preferred chat assistant for guided setup. Use TRY-THIS-EXAMPLE.txt for a fictional check. ${guide[id].use}
${guide[id].action}
Reusable instructions are in skills/${id}/SKILL.md. Remove private data first. Compare the answer with the original.

## Check the logic

With Node.js 22 or later, run **npm test** here. The tests cover the included source module. The browser copy is prebuilt. Changes to source need a rebuild from the full playground project.

## Next step

${c.learn}

[${c.link}](${url(id, "demo", "tool_pack")}) • [Explore the course](${url(id, "course", "tool_pack")})

Example records are fictional. See assets/cogniz-license.txt for the code licence. The bundled third-party components keep their own licences.
`,
  );
  const bytes = zipSync(files, { level: 6 });
  tool.size =
    bytes.length < 1e6 ? Math.ceil(bytes.length / 1024) + " KB" : (bytes.length / 1048576).toFixed(1) + " MB";
  write("dist/packs/cogniz-" + id + ".zip", bytes);
  console.log(c.name, tool.size);
}
const all = await bundle(ids);
write("dist/packs/cogniz-playground.html", portable(all, true, true));
all["index.html"] = strToU8(publicPage());
all["challenge/index.html"] = strToU8(publicPage(true));
all[".nojekyll"] = strToU8("");
all["assets/workflow.png"] = read("assets/workflow.png");
all["assets/playground-preview.png"] = read("docs/playground-preview.png");
all["assets/challenge-preview.png"] = read("docs/challenge-preview.png");
for (const [path, data] of Object.entries(all)) write("dist/" + path, data);
