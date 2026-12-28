import { businessController } from "./business.js";
import { guide, coach } from "./guide.js";
import * as shared from "./shared.js";
import { catalog, url } from "./catalog.js";
const { escape: esc } = shared;
export function start(tools, icons) {
  const ids = Object.keys(tools),
    single = ids.length === 1;
  const portable = document.documentElement.hasAttribute("data-portable");
  const available = !portable && !single;
  const params = new URLSearchParams(location.search);
  const entry = document.documentElement.dataset.challenge;
  const initialTool = ids.includes(entry) ? entry : ids[0];
  const github = "https://github.com/cognizonline/business-automations";
  const practiceId = params.get("practice");
  const walkId = params.get("walk");
  const allDownload = () =>
    `<a class="btn primary" download href="packs/cogniz-playground.html" data-all>${icon("download", 17)} Download all five tools</a>`;
  const $ = (s) => document.querySelector(s);
  let current,
    timer,
    practising = !single && (params.get("challenge") ?? (entry ? "1" : "0")) === "1";
  let work = {},
    unmount = {};
  const originals = {},
    trials = {},
    completed = new Set();
  function icon(name, size = 18) {
    return `<svg width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.circle}</svg>`;
  }
  const link = (text, view = "course", cls = "btn primary") =>
    `<a class="${cls}" href="${esc(url(current, view, single ? "tool_pack" : "playground"))}" rel="noopener noreferrer" target="_blank">${text} ${icon("arrow-up-right", 16)}</a>`;
  const dialog = $("dialog");
  function toast(message) {
    const t = $("#toast");
    if (dialog.open) dialog.append(t);
    else document.body.append(t);
    t.textContent = message;
    t.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (t.hidden = true), 3000);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard");
      return true;
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      (dialog.open ? dialog : document.body).append(t);
      t.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {}
      t.remove();
      if (copied) toast("Copied to clipboard");
      else
        modal(
          "Copy manually",
          `<label class="field">Select and copy this text<textarea readonly rows="10">${esc(text)}</textarea></label>`,
        );
      return copied;
    }
  }
  function modal(title, markup) {
    dialog.classList.remove("business-dialog");
    document.body.append($("#toast"));
    dialog.innerHTML = `<div class="panel-head"><h2 id="modal-name">${title}</h2><button type="button" class="icon-btn" aria-label="Close dialog" data-close>${icon("x")}</button></div><div class="panel-body stack">${markup}</div>`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    $("[data-close]").onclick = () => dialog.close();
  }
  dialog.onclick = (e) => {
    const r = dialog.getBoundingClientRect();
    if (
      e.target === dialog &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      dialog.close();
  };
  const toolIcon = (id) => `<span class="tool-icon ${id}">${icon(catalog[id].icon, 21)}</span>`;
  function skill(id = current) {
    if (business.open && !practising) return business.skill(id);
    const text = tools[id].skill,
      g = guide[id],
      title = catalog[id].name;
    modal(
      "Use with ChatGPT or Claude",
      `<div class="row">${toolIcon(id)}<h3>${title}</h3></div>
       <p>Copy a prompt, open a new chat in <a class="coach-chat" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT</a> or <a class="coach-chat" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Claude</a>, then paste and send it. Keep this tab open.</p>
       <div class="coach-choices" role="group" aria-label="Choose a prompt">
         <button type="button" aria-pressed="true" data-coach>Guide me step by step</button>
         <button type="button" aria-pressed="false" data-verify>Check an example</button>
       </div>
       <div id="ai-choice" class="stack"></div>
       <p class="hint">These prompts contain only example details. If you share your own data later, remove names, contact details and account information first.</p>
       <details class="coach-detail"><summary>Using your own data</summary><p>${esc(g.action)}</p></details>
       <details class="coach-detail" id="raw-skill"><summary>Reusable AI skill (optional)</summary><p>For an assistant that accepts skill files, save this tool’s SKILL.md. You can also copy the instructions into a chat.</p><pre>${esc(text)}</pre><div class="row"><button class="btn small" id="skill-copy">${icon("copy", 15)} Copy instructions</button><button class="btn small" id="skill-save">${icon("download", 15)} Save SKILL.md</button></div></details>`,
    );
    function choose(sample) {
      const prompt = sample ? g.verify : coach(id);
      const fresh = new URL(document.baseURI);
      fresh.search = (sample ? "?practice=" : "?walk=") + id;
      fresh.hash = id;
      $("[data-coach]").setAttribute("aria-pressed", String(!sample));
      $("[data-verify]").setAttribute("aria-pressed", String(sample));
      $("#ai-choice").innerHTML =
        `<p>${sample ? (id === "quote" || id === "enquiry" ? "When your AI replies, open the practice copy below. It’s ready for you to paste the answer." : "Open the practice copy to compare your AI’s answer with the same example. No need to paste the answer back.") : "Tell your AI what you see. It will guide you one step at a time. No uploads or API keys needed."}</p>
        <div class="row"><button class="btn primary" id="prompt-copy">${icon("copy", 16)} Copy prompt</button><button class="btn" id="prompt-save">${icon("download", 16)} Save .txt</button></div>
        <div class="coach-practice"><a id="practice-link" href="${esc(fresh.href)}" target="_blank" rel="noopener noreferrer">Open practice copy ${icon("arrow-up-right", 16)}</a><p class="hint">A new tab with fictional data. Your work stays here.</p></div>
        <details class="coach-detail"><summary>Read the prompt</summary><textarea rows="6" aria-label="Prompt to paste into your AI" readonly>${esc(prompt)}</textarea></details>`;
      $("#prompt-copy").onclick = () => copy(prompt);
      $("#prompt-save").onclick = () =>
        shared.download("cogniz-" + id + (sample ? "-example" : "-guide") + ".txt", prompt);
    }
    $("[data-coach]").onclick = () => choose(false);
    $("[data-verify]").onclick = () => choose(true);
    choose(false);
    $("#skill-copy").onclick = () => copy(text);
    $("#skill-save").onclick = () => shared.download("SKILL.md", text, "text/markdown");
  }
  function packs() {
    modal(
      "Free tool packs",
      `<p><b>On a computer</b>, save the HTML file and double-click it to open in a browser. All five tools work offline, including photo scanning.</p>${allDownload()}<p class="hint">For one tool, download a ZIP below. Extract it, open <b>index.html</b> and select <b>Use with my AI</b> for help.</p>${ids.map((id) => `<div class="pack row">${toolIcon(id)}<div><strong>${catalog[id].name}</strong><button type="button" data-skill="${id}">AI guide & skill</button></div><a class="btn small" href="packs/cogniz-${id}.zip" download aria-label="Download ${catalog[id].name}, ${tools[id].size}">${icon("download", 16)} ${tools[id].size}</a></div>`).join("")}<p class="hint">These downloads start with examples. To move your own records, use Download backup in the business workspace, then Restore backup in the new copy.</p>`,
    );
    for (const el of dialog.querySelectorAll("[data-skill]")) el.onclick = () => skill(el.dataset.skill);
  }
  function how() {
    if (business.open && !practising) return business.help(current);
    const c = catalog[current];
    modal(
      "How it works",
      `<div class="row">${toolIcon(current)}<h3>${c.name}</h3></div><p>${c.goal}</p><ol class="stack"><li>${esc(guide[current].start)}</li><li>${esc(guide[current].next)}</li><li>The sample tab clears on refresh. Choose Use for my business for an empty workspace, local saving and backups.</li></ol><div class="notice">The tools use local rules and templates. Photo scanning uses local text recognition. No AI service, inbox or payment account is connected. Remove private details before pasting anything into an external AI.</div>${available ? allDownload() : ""}<div class="row"><button class="btn" id="how-skill">${icon("book-open")} AI instructions</button>${link(c.link, "demo")}</div>`,
    );
    $("#how-skill").onclick = () => skill();
  }
  const ui = { ...shared, toast, icon, copy, openSkill: () => skill() };
  $("#app").innerHTML = `<header><div class="wrap nav">
    <a class="brand" href="#${ids[0]}" aria-label="Cogniz home"><img src="./assets/mark.svg" width="36" height="36" alt="">Cogniz</a>
    <nav aria-label="Main"><a href="#${ids[0]}" class="nav-active" aria-current="page">${single ? "Offline tool" : "Playground"}</a>
    ${available ? `<button type="button" id="packs">Tool packs</button>` : ""}<button type="button" id="help">How it works</button>
      <a class="github-link" href="${github}" target="_blank" rel="noopener noreferrer">${icon("star", 16)} Star on GitHub</a></nav>
    <div id="learn"></div><button class="icon-btn" type="button" id="menu" aria-label="Open menu" aria-expanded="false">${icon("menu", 21)}</button>
    </div></header>
    <main class="wrap"><section id="business-head" aria-label="Business workspace" hidden></section><div class="intro">
     <div> <h1>${single ? catalog[ids[0]].name : "Automation playground"}</h1>
      <p>${single ? catalog[ids[0]].goal : "Explore the sample data below or start with your own business."}</p>
      <div class="benefits row">
      <button class="btn primary" type="button" id="business-start">${icon("briefcase-business", 17)} <span>Use for my business</span></button>
      <button class="btn" type="button" id="guide-top">${icon("messages-square", 16)} Connect my AI</button>
      ${single ? "" : '<button type="button" id="try-it"></button>'}
      ${available ? `<button type="button" id="offline-top">${icon("download", 16)} Save offline</button>` : ""}</div></div>
     ${single ? "" : '<img src="./assets/workflow.png" alt="" width="2048" height="778">'}
    </div>
    ${single ? "" : `<div class="tabs" role="tablist" aria-label="Business tools">${ids.map((id) => `<button role="tab" id="tab-${id}" aria-controls="tool-${id}" data-tab="${id}">${toolIcon(id)}<span class="wide">${catalog[id].name}</span><span class="compact">${catalog[id].short}</span></button>`).join("")}</div>`}
    <div id="lesson" hidden></div>
    <section id="practice-tip" class="trial" aria-label="AI practice" hidden></section>
    ${ids.map((id) => `<div id="tool-${id}" ${single ? "" : `role="tabpanel" aria-labelledby="tab-${id}"`} hidden></div>`).join("")}
    <div id="bridge"></div>
    </main>
    <footer class="wrap spread"><span>Built by Cogniz in South Africa</span><a href="${github}" class="github-link" target="_blank" rel="noopener noreferrer">${icon("star", 15)} Star on GitHub</a><span class="row">${icon("lock-keyhole", 14)} <span id="save-note">Save your work before closing the tab.</span></span></footer>`;
  const business = businessController({
    modal,
    dialog,
    icon,
    toast,
    copy,
    available,
    single,
    toolId: ids[0],
    onChange(reset = true) {
      if (reset) {
        for (const dispose of Object.values(unmount)) if (typeof dispose === "function") dispose();
        for (const root of Object.values(work)) root.remove();
        work = {};
        unmount = {};
      }
      if (practising) practise(false);
      else show();
    },
    onDemo() {
      single ? show() : practise(true);
    },
    onAI() {
      skill();
    },
  });
  $("#business-start").onclick = () => business.begin();
  $("#help").onclick = () => {
    menu(false);
    how();
  };
  $("#guide-top").onclick = () => skill();
  if (available) $("#offline-top").onclick = packs;
  if (available)
    $("#packs").onclick = () => {
      menu(false);
      packs();
    };
  function menu(on) {
    $("nav").classList.toggle("open", on);
    $("#menu").setAttribute("aria-expanded", String(on));
  }
  $("#menu").onclick = () => menu(!$("nav").classList.contains("open"));
  document.addEventListener("click", (e) => {
    if (!e.target.closest("nav,#menu")) menu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") menu(false);
  });
  $(".nav-active").onclick = () => menu(false);
  // A nested challenge page uses the parent directory for shared assets.
  // Keep home links inside this document so switching tabs preserves work.
  if (entry) {
    for (const anchor of document.querySelectorAll("header a[href^='#']")) {
      anchor.href = new URL(anchor.getAttribute("href"), location.href).href;
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        location.hash = ids[0];
      });
    }
  }
  const estimates = {};
  function time() {
    const id = current,
      inputs = (estimates[id] ??= ["", "", ""]);
    modal(
      "How much time could you save?",
      `<p>Time a few ${catalog[id].unit} both ways. Include the time it takes you to check the output.</p>${["Tasks per week", "Minutes per task now", "Minutes with this tool, including review"].map((name, j) => `<label class="field">${name}<input type="number" min="0" max="100000" step="${j ? ".1" : "1"}" value="${esc(inputs[j])}" placeholder="Enter your figure"></label>`).join("")}<div class="notice" role="status" id="estimate"></div><p class="hint">This estimate uses four weeks. It excludes setup and maintenance time.</p>`,
    );
    const els = Array.from(dialog.querySelectorAll("input"));
    function calc() {
      els.forEach((el, j) => (inputs[j] = el.value));
      const hours = (+inputs[0] * (inputs[1] - inputs[2]) * 4) / 60;
      $("#estimate").textContent = els.some((el) => !el.value || !el.validity.valid)
        ? "Enter all three figures to calculate your estimate."
        : Math.abs(hours).toLocaleString("en-ZA", { maximumFractionDigits: 2 }) +
          " hours " +
          (hours < 0 ? "extra" : "saved") +
          " over four weeks.";
    }
    els.forEach((el) => (el.oninput = calc));
    calc();
  }
  function practise(on) {
    practising = on;
    const href = new URL(location.href);
    if (on) href.searchParams.set("challenge", "1");
    else if (entry) href.searchParams.set("challenge", "0");
    else href.searchParams.delete("challenge");
    if (href.protocol !== "file:") history.replaceState(null, "", href);
    show();
    if (on) $("#lesson").scrollIntoView({ block: "nearest" });
  }
  function casePanel() {
    if (single) return;
    const lesson = $("#lesson");
    const trigger = $("#try-it");
    trigger.innerHTML = practising
      ? business.open
        ? "Return to my business"
        : "Return to my work"
      : icon("flag", 15) + " Try a demo";
    trigger.onclick = () => practise(!practising);
    lesson.hidden = !practising;
    if (!practising) return;
    const c = catalog[current],
      done = completed.has(current);
    const cut = ids.indexOf(current) + 1;
    const nextKey = [...ids.slice(cut), ...ids.slice(0, cut)].find((key) => !completed.has(key));
    lesson.className = "trial" + (done ? " complete" : "");
    lesson.innerHTML = `<div><div class="row">${icon(done ? "circle-check" : "flag", 17)}<strong>${done ? "Challenge complete" : "Sample challenge"}</strong><span>${completed.size} of 5 solved</span></div>
      <p role="status">${done ? c.lesson : c.task}</p></div>
      <div class="row">${current === "invoice" && !done ? '<button class="btn small" id="find-payment">Find F102</button>' : ""}${done ? (nextKey ? `<button id="next-case" class="btn small">Next challenge ${icon("arrow-right", 15)}</button>` : link("See membership", "membership", "btn small primary")) : ""}
      <button class="btn ghost small" id="end-case">Exit practice</button></div>`;
    $("#end-case").onclick = () => practise(false);
    if ($("#find-payment"))
      $("#find-payment").onclick = () => {
        const sample = $("#tool-invoice");
        const row = Array.from(sample.querySelectorAll("[data-reg-index]")).find(
          (button) => button.querySelector(".reg-client small")?.textContent === "F102",
        );
        if (!row || !sample.querySelector('[data-reg="label"]').textContent.startsWith("Example")) {
          toast("Use Load example in the practice register to find F102.");
          return;
        }
        row.click();
        const target =
          sample.querySelector('[data-reg="extra"]') || sample.querySelector('[data-reg="preview"]');
        target.scrollIntoView({ block: "center" });
        target.focus({ preventScroll: true });
      };
    if ($("#next-case")) $("#next-case").onclick = () => (location.hash = nextKey);
  }
  function show() {
    const id = ids.includes(location.hash.slice(1)) ? location.hash.slice(1) : initialTool;
    current = id;
    const c = catalog[id];
    document.title = c.name + " • Cogniz " + (single ? "tool" : "playground");
    $("#toast").hidden = true;
    casePanel();
    const active = business.open && !practising;
    const practiceCopy = ids.includes(practiceId) || ids.includes(walkId);
    document.body.classList.toggle("business-active", active);
    $(".intro").hidden = active;
    $("#business-start").hidden = practising || practiceCopy;
    $("#business-start span").textContent = business.exists ? "Return to my business" : "Use for my business";
    $("#save-note").textContent = active
      ? "Download a private backup before changing devices."
      : "Demo changes last until you close or refresh the tab.";
    business.render(active);
    const tip = $("#practice-tip");
    tip.hidden = practising || active || !practiceCopy;
    if (!tip.hidden) {
      const compare = ids.includes(practiceId);
      tip.innerHTML = `<div><strong>Practice copy · ${esc(c.name)}</strong><p>${esc(compare ? guide[id].tip : "Follow your AI’s steps using the fictional example in this tab. Return to your original tab for your own work.")}</p></div>
        <div class="stack">${compare && ["quote", "enquiry"].includes(id) ? '<button class="btn primary small" id="go-to-answer">Go to answer box</button>' : ""}<button class="btn small" id="copy-again">${icon("copy", 16)} ${compare ? "Copy example prompt" : "Copy guide prompt"}</button></div>`;
      if ($("#go-to-answer"))
        $("#go-to-answer").onclick = () => {
          const area = $("#tool-" + id);
          const box = area.querySelector(id === "quote" ? '[name="ai"]' : '[data-enq="json"]');
          const details = box.closest("details");
          if (details) details.open = true;
          const target = box.closest("[hidden]") ? area.querySelector('[name="mode"]') : box;
          target.scrollIntoView({ block: "center" });
          target.focus();
          if (target !== box) toast("Choose Use my AI’s suggestions first.");
        };
      $("#copy-again").onclick = () => copy(compare ? guide[id].verify : coach(id));
    }
    for (const key of ids) {
      const area = $("#tool-" + key);
      area.hidden = key !== id;
      if (!single) {
        const tab = $("#tab-" + key);
        tab.setAttribute("aria-selected", key === id ? "true" : "false");
        tab.tabIndex = key === id ? 0 : -1;
      }
      const pool = practising ? trials : active ? work : originals;
      if (id !== key && area.firstElementChild !== pool[key]) area.replaceChildren();
      if (id === key) {
        if (!pool[key]) {
          pool[key] = document.createElement("div");
          area.replaceChildren(pool[key]);
          const solved = () => {
            if (!practising || key !== current || completed.has(key)) return;
            completed.add(key);
            casePanel();
            toast("Challenge complete · " + completed.size + " of 5");
            requestAnimationFrame(() => $("#lesson").scrollIntoView({ block: "nearest" }));
          };
          const ctx = active
            ? { ...ui, business: business.context(key), openSkill: () => skill(key) }
            : practising
              ? { ...ui, solved }
              : { ...ui, compare: ids.includes(practiceId) };
          const dispose = tools[key].mount(pool[key], ctx);
          if (active) unmount[key] = dispose;
        } else if (area.firstElementChild !== pool[key]) area.replaceChildren(pool[key]);
      }
    }
    $("#learn").innerHTML = link("Explore courses", "courses");
    $("#bridge").innerHTML = `<div class="extras row">
      <button class="btn ghost" data-use>${icon("book-open")} Use with my AI</button>
      <button class="btn ghost" data-time>${icon("timer")} Estimate time saved</button>
      ${available ? `<a class="btn ghost" href="packs/cogniz-${id}.zip" download>${icon("download")} Download this tool</a>` : ""}</div>
      <section class="course"><div><span>COGNIZ COURSES</span><h2>${c.next}</h2><p>${c.learn}</p><p class="member">Members get guided practice, AI skills and feedback from the course helper. ${link("See membership", "membership", "member-link")}</p></div>
      <div class="stack">${link({ "automation-basics": "Explore Automation Basics", "ai-basics": "Explore AI Basics", "spreadsheets-reporting": "Explore Spreadsheets & Reporting" }[c.course])}${link(c.link, "demo", "demo-link")}</div></section>`;
    $("[data-use]").onclick = () => skill();
    $("[data-time]").onclick = time;
  }
  document.querySelectorAll("[data-tab]").forEach((el, j) => {
    el.onclick = () => (location.hash = el.dataset.tab);
    el.onkeydown = (e) => {
      const k = {
        ArrowLeft: (j + ids.length - 1) % ids.length,
        ArrowRight: (j + 1) % ids.length,
        Home: 0,
        End: ids.length - 1,
      }[e.key];
      if (k !== undefined) {
        e.preventDefault();
        $("#tab-" + ids[k]).focus();
        location.hash = ids[k];
      }
    };
  });
  window.addEventListener("hashchange", () => {
    show();
    if (practising) $("#lesson").scrollIntoView({ block: "nearest" });
  });
  show();
  if (!practising && !ids.includes(practiceId) && !ids.includes(walkId)) {
    if (params.get("business") === "1") {
      const href = new URL(location.href);
      href.searchParams.delete("business");
      if (href.protocol !== "file:") history.replaceState(null, "", href);
      business.begin();
    } else business.resume();
  }
}
