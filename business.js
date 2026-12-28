import { escape as esc, download } from "./shared.js";
import { sectors, directions, aiSteps, businessPrompt } from "./templates.js";
import {
  createSpace,
  readProfile,
  listProfiles,
  updateProfile,
  forgetProfile,
  readBackup,
  backupOf,
  writer,
  backupLimit,
} from "./vault.js";
import { catalog } from "./catalog.js";

const $ = (s) => document.querySelector(s);
const initials = (name) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
const avatar = (p) =>
  p.logo
    ? `<img class="biz-logo" src="${esc(p.logo)}" alt="">`
    : `<span class="biz-logo" aria-hidden="true">${esc(initials(p.name))}</span>`;
const stamp = (t) => new Date(t).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });
const error = (node, e) => {
  node.textContent = e.message || "This action could not be completed.";
  node.hidden = false;
  node.scrollIntoView({ block: "nearest" });
};

async function readLogo(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw Error("Choose a PNG, JPEG or WebP logo up to 5 MB.");
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const scale = Math.min(1, 480 / image.naturalWidth, 240 / image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/png");
    if (data.length > 600000) throw Error();
    return data;
  } catch {
    throw Error("We couldn’t read the logo. Try a smaller PNG or JPEG.");
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export function businessController({
  modal,
  dialog,
  icon,
  toast,
  copy,
  onChange,
  onDemo,
  onAI,
  available,
  single,
  toolId,
}) {
  const sessionKey = "cogniz.business.tab." + (single ? toolId : "all");
  const bar = $("#business-head");
  const unfinished = new Set();
  const pendingNote = () =>
    "Save or cancel the open form in " +
    [...unfinished].map((id) => catalog[id].short).join(" and ") +
    " before changing profiles. Backups exclude unsubmitted entries.";
  function readyToLeave() {
    if (!unfinished.size) return true;
    if (dialog.open && $("[data-access-error]")) error($("[data-access-error]"), Error(pendingNote()));
    else toast(pendingNote());
    return false;
  }
  let space,
    writes,
    paused = false,
    step = 0;
  const remembered = (id) => {
    try {
      if (id) sessionStorage.setItem(sessionKey, id);
      else sessionStorage.removeItem(sessionKey);
    } catch {}
  };
  const profileIcon = (name) => icon(name, 16);
  function formModal(title, body) {
    modal(title, body);
    dialog.classList.add("business-dialog");
    return ++step;
  }
  function state() {
    if (!space || bar.hidden) return;
    const el = $("#biz-status");
    if (!el) return;
    const txt = space.error
      ? "Backup needed"
      : unfinished.size
        ? "Unsaved entry"
        : !space.persist
          ? "This session only"
          : writes.busy
            ? "Saving…"
            : "Saved on this device";
    if (el.textContent !== txt) el.textContent = txt;
    el.className = space.error ? "failed" : space.persist && !unfinished.size ? "kept" : "temporary";
    const alert = $("#biz-warning");
    const notice = space.error || (unfinished.size ? pendingNote() : "");
    alert.hidden = !notice;
    if (alert.textContent !== notice) alert.textContent = notice;
  }
  function activate(next) {
    ++step;
    if (dialog.open) dialog.close();
    space = next;
    unfinished.clear();
    paused = false;
    writes = space && writer(space, state);
    remembered(space?.persist ? space.id : null);
    onChange();
  }
  function backup() {
    if (!space) return;
    const slug = space.profile.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 45);
    try {
      download(
        "cogniz-" + slug + "-" + new Date().toISOString().slice(0, 10) + ".json",
        backupOf(space),
        "application/json",
      );
      toast("Backup requested. Check Downloads and keep the file private.");
    } catch (e) {
      const warning = dialog.open ? $("[data-access-error]") : $("#biz-warning");
      error(warning, Error("Backup failed. Keep this tab open and export individual files. " + e.message));
    }
  }
  function guard() {
    return !!(unfinished.size || space?.error || space?.dirty || writes?.busy);
  }
  window.addEventListener("beforeunload", (e) => {
    if (guard()) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  function render(active) {
    bar.hidden = !active;
    if (!active) {
      bar.replaceChildren();
      return;
    }
    const p = space.profile;
    bar.innerHTML = `<div class="biz-line">
      <div class="biz-identity">${avatar(p)}<div>
      <div class="biz-kicker">Business workspace</div>
      <h1>${esc(p.name)}</h1>
      <div class="biz-meta"><span>${esc(p.industryName)}</span><span id="biz-status" role="status"></span></div></div></div>
      <div class="biz-buttons">
        <button class="btn primary" data-biz="ai">${profileIcon("messages-square")} Connect my AI</button>
        <button class="btn" data-biz="manage">${profileIcon("settings-2")} My business</button>
        <button class="btn" data-biz="backup" title="Includes your business records. Store privately.">${profileIcon("download")} Download backup</button>
        <button class="btn ghost" data-biz="demo">${profileIcon("flag")} Try a demo</button>
      </div></div><p role="alert" class="notice warn" hidden id="biz-warning"></p>`;
    state();
    $('[data-biz="ai"]').onclick = onAI;
    $('[data-biz="manage"]').onclick = manage;
    $('[data-biz="backup"]').onclick = backup;
    $('[data-biz="demo"]').onclick = () => {
      if (single) paused = true;
      onDemo();
    };
  }

  function manage() {
    const p = space.profile;
    formModal(
      "My business",
      `<div class="biz-identity">${avatar(p)}<div><h3>${esc(p.name)}</h3>
      <p class="hint">${esc(p.industryName)} · ${p.language === "af" ? "Afrikaans" : "English"} · ZAR · ${p.vat}% VAT</p></div></div>
      <div class="biz-command-grid">
      <button class="btn" data-edit-profile>${profileIcon("pencil")} Edit profile</button>
      <button class="btn" data-switch-profile>${profileIcon("building-2")} Switch business</button>
      <button class="btn" data-backup>${profileIcon("download")} Download backup</button>
      ${space.persist ? '<button class="btn" data-leave>Close workspace</button>' : '<button class="btn" data-keep>Save on this device</button>'}
      </div>
      <p class="notice">${space.persist ? "Saved in this browser on this device. Anyone using this browser profile can open it. Clearing browser data may erase your work." : "This session ends if you refresh or close the tab. Save on this device or download a backup first."}</p>
      <p class="hint">A backup contains your profile, prices, drafts and saved records in a readable JSON file. Keep it private. To restore it, choose Switch business → Restore backup. Receipt photos are excluded. Public downloads never include your records.</p>
      <p role="alert" class="notice warn" data-access-error hidden></p>
      <div class="spread"><button data-new-profile class="btn small">${profileIcon("plus")} New business</button>
      <button class="btn small danger-link" data-forget>${space.persist ? "Delete local profile" : "Discard session"}</button></div>`,
    );
    const warn = $("[data-access-error]");
    const safeSwitch = async (fn) => {
      if (!readyToLeave()) return;
      const originalSpace = space;
      const ok = await writes.flush();
      if (!dialog.open || !warn.isConnected || space !== originalSpace) return;
      if (!ok || space.dirty) {
        const why = !ok
          ? "Some changes in this tab could not be saved. Switching will discard them. Other saved copies stay as they are."
          : "Leaving this session removes your unsaved work.";
        if (
          !confirm(
            why +
              " Choose Cancel to save a backup first. Have you kept everything you need and want to continue?",
          )
        )
          return;
      }
      fn();
    };
    $("[data-edit-profile]").onclick = () => editor(true);
    $("[data-switch-profile]").onclick = () => safeSwitch(() => chooser(true));
    $("[data-new-profile]").onclick = () => safeSwitch(() => editor(false));
    $("[data-backup]").onclick = backup;
    if (space.persist) $("[data-leave]").onclick = () => safeSwitch(() => activate(null));
    else
      $("[data-keep]").onclick = async (ev) => {
        if (!readyToLeave()) return;
        const button = ev.currentTarget;
        button.disabled = true;
        try {
          activate(await createSpace(space.profile, true, space.tools));
        } catch (e) {
          error(warn, e);
          button.disabled = false;
        }
      };
    $("[data-forget]").onclick = () => {
      if (!readyToLeave()) return;
      formModal(
        space.persist ? "Delete local profile" : "Discard session",
        `<p>This removes <strong>${esc(p.name)}</strong> and its records from ${space.persist ? "this browser" : "this tab"}. Keep a backup if you may need them again.</p>
        <button class="btn small" data-backup>Download backup</button>
        <label class="field">Type the business name to confirm<input id="confirm-business" autocomplete="off"></label>
        <p class="notice warn" role="alert" hidden data-access-error></p>
        <div class="spread"><button class="btn" id="cancel-forget">Keep business</button><button id="confirm-forget" class="btn danger-link" disabled>Remove ${space.persist ? "profile" : "session"}</button></div>`,
      );
      $("[data-backup]").onclick = backup;
      $("#cancel-forget").onclick = manage;
      const input = $("#confirm-business"),
        btn = $("#confirm-forget");
      input.oninput = () => (btn.disabled = input.value !== p.name);
      btn.onclick = async () => {
        if (input.value !== p.name) return;
        btn.disabled = true;
        try {
          await writes.flush();
          await forgetProfile(space);
          activate(null);
          toast("Business removed from this device.");
        } catch (e) {
          error($("[data-access-error]"), e);
          btn.disabled = false;
        }
      };
    };
  }
  async function chooser(always = false) {
    const ticket = ++step;
    let profiles = [],
      reason = "";
    try {
      profiles = await listProfiles();
    } catch (e) {
      reason = e.message;
    }
    if (ticket !== step) return;
    if (!profiles.length && !always) {
      editor(false, null, reason);
      return;
    }
    formModal(
      "Choose a business",
      `<p>Open a profile saved in this browser, or start a separate workspace.</p>
      <div class="biz-profiles">${profiles.map(({ id, profile: p, updated }) => `<button data-profile-id="${esc(id)}" class="biz-profile">${avatar(p)}<span><strong>${esc(p.name)}</strong><small>${esc(p.industryName)} · ${esc(stamp(updated))}</small></span>${profileIcon("chevron-right")}</button>`).join("")}</div>
      <p role="alert" class="notice warn" data-access-error ${reason ? "" : "hidden"}>${esc(reason)}</p>
      <div class="row"><button class="btn primary" data-new-profile>${profileIcon("plus")} New business</button>${restoreButton()}</div>`,
    );
    bindRestore();
    $("[data-new-profile]").onclick = () => editor(false, null, reason);
    for (const btn of dialog.querySelectorAll("[data-profile-id]"))
      btn.onclick = async () => {
        const warn = $("[data-access-error]");
        try {
          const next = await readProfile(btn.dataset.profileId);
          if (dialog.open && btn.isConnected) activate(next);
        } catch (e) {
          error(warn, e);
        }
      };
  }
  const restoreButton = () =>
    `<button class="btn" type="button" data-restore>${profileIcon("upload")} Restore backup</button><input data-backup-file type="file" accept=".json,application/json" hidden>`;
  function bindRestore() {
    const input = $("[data-backup-file]"),
      warn = $("[data-access-error]");
    $("[data-restore]").onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        if (file.size > backupLimit) throw Error("Backups can be up to 48 MB.");
        const restored = readBackup(await file.text());
        if (input.isConnected) editor(false, restored);
      } catch (e) {
        error(warn, e);
      }
      input.value = "";
    };
  }
  function editor(edit = false, restored = null, reason = "") {
    if (edit && !readyToLeave()) return;
    const original = restored?.profile || (edit ? space.profile : null);
    const p = original || {
      name: "",
      industry: "general",
      services: "",
      contact: "",
      logo: "",
      language: "en",
      vat: 0,
      valid: 14,
      terms: "",
      followUpDays: 3,
    };
    let logo = p.logo;
    formModal(
      edit ? "Edit business profile" : restored ? "Restore as a new business" : "Set up your business",
      `
    <form id="business-form" autocomplete="off" class="stack">
      ${restored ? `<p class="notice">This creates a copy with saved work from ${Object.keys(restored.tools).length} tools. Existing profiles stay separate. Check the name and settings below.</p>` : ""}
      <div class="biz-details">
        <div class="biz-avatar">${avatar(p)}<input type="file" id="biz-logo-file" accept="image/png,image/jpeg,image/webp" hidden>
        <button type="button" data-logo-upload>${logo ? "Change logo" : "Add logo"}</button><button type="button" data-logo-remove ${logo ? "" : "hidden"}>Remove</button></div>
        <div class="stack">
        <label class="field">Business name<input name="name" maxlength="80" placeholder="Your trading name" required value="${esc(p.name)}"></label>
        <label class="field">Industry template<select name="industry">${Object.entries(sectors)
          .map(
            ([k, v]) => `<option value="${k}" ${k === p.industry ? "selected" : ""}>${esc(v.name)}</option>`,
          )
          .join("")}</select></label>
        </div>
      </div>
      <div class="biz-template" data-template></div>
      <div class="biz-fields"><label class="field">Contact or location <input name="contact" placeholder="Shown on quotes" maxlength="140" value="${esc(p.contact)}"></label>
      <label class="field">Default language<select name="language"><option value="en">English</option><option value="af" ${p.language === "af" ? "selected" : ""}>Afrikaans</option></select></label></div>
      <details class="coach-detail biz-prefs" ${edit ? "open" : ""}><summary>Services, quote terms & follow-up timing</summary>
        <label class="field">Your services<textarea name="services" rows="2" maxlength="400" placeholder="Add a brief description">${esc(p.services)}</textarea></label>
        <div class="biz-fields counts">
          <label class="field">VAT (%)<input name="vat" type="number" min="0" max="100" step="0.01" required value="${p.vat}"></label>
          <label class="field">Quote valid (days)<input name="valid" type="number" min="1" max="365" required value="${p.valid}"></label>
          <label class="field">Follow up (days)<input name="followUpDays" type="number" min="1" max="365" required value="${p.followUpDays}"></label>
        </div>
        <label class="field">Default quote terms<textarea name="terms" rows="2" maxlength="600" placeholder="Scope, payment schedule or exclusions">${esc(p.terms)}</textarea></label>
        <p class="hint">All figures use rand. Check your own VAT setting. Existing quotes and saved rates keep their values.</p>
      </details>
      ${
        edit
          ? ""
          : `<div class="biz-choice">
        <label><input type="radio" name="storage" value="local" ${reason ? "disabled" : "checked"}> Save on this device</label>
        <label><input type="radio" name="storage" value="session" ${reason ? "checked" : ""}> This session only</label>
        <p class="hint" data-storage-note></p>
      </div>`
      }
      <p class="notice warn" data-access-error role="alert" ${reason ? "" : "hidden"}>${esc(reason)}</p>
      <div class="spread biz-submit">${!edit && !restored ? restoreButton() : '<button class="btn" type="button" data-cancel-profile>Cancel</button>'}<button type="submit" class="btn primary">${edit ? "Save profile" : restored ? "Restore as copy" : "Create workspace"} ${icon("arrow-right", 16)}</button></div>
    </form>`,
    );
    const form = $("#business-form"),
      f = form.elements,
      warn = $("[data-access-error]"),
      submit = form.querySelector('[type="submit"]');
    const visual = () => {
      const node = $(".biz-avatar .biz-logo");
      node.outerHTML = avatar({ logo, name: f.namedItem("name").value.trim() || "Your business" });
      $("[data-logo-remove]").hidden = !logo;
      $("[data-logo-upload]").textContent = logo ? "Change logo" : "Add logo";
    };
    const settings = () => {
      const x = sectors[f.industry.value];
      $("[data-template]").innerHTML =
        `<strong>${esc(x.work)}</strong><p>${x.rates.length ? esc(x.rates.map((r) => r[1]).join(" · ")) + " · You set the prices." : "Start with an empty price list and customise your services."}</p>`;
      f.services.placeholder = x.work;
    };
    settings();
    let previousIndustry = f.industry.value;
    f.industry.onchange = () => {
      if (f.services.value.trim() === sectors[previousIndustry].work)
        f.services.value = sectors[f.industry.value].work;
      previousIndustry = f.industry.value;
      settings();
    };
    f.namedItem("name").oninput = visual;
    visual();
    const file = $("#biz-logo-file");
    $("[data-logo-upload]").onclick = () => file.click();
    $("[data-logo-remove]").onclick = () => {
      logo = "";
      file.value = "";
      visual();
    };
    file.onchange = async () => {
      if (!file.files[0]) return;
      submit.disabled = true;
      try {
        const value = await readLogo(file.files[0]);
        if (!form.isConnected) return;
        logo = value;
        visual();
        warn.hidden = true;
      } catch (e) {
        error(warn, e);
      } finally {
        submit.disabled = false;
        file.value = "";
      }
    };
    form.addEventListener(
      "invalid",
      (e) => {
        const details = e.target.closest("details");
        if (details) details.open = true;
      },
      true,
    );
    if ($("[data-restore]")) bindRestore();
    if ($("[data-cancel-profile]"))
      $("[data-cancel-profile]").onclick = () => (edit ? manage() : chooser(true));
    if (!edit) {
      const note = () => {
        $("[data-storage-note]").textContent =
          f.storage.value === "local"
            ? "Profile and records are readable by anyone using this browser profile. Keep backups. Choose session only on shared computers."
            : "Nothing is saved to browser storage. Download a backup before closing or refreshing.";
      };
      for (const radio of form.querySelectorAll('[name="storage"]')) radio.onchange = note;
      note();
    }
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (submit.disabled) return;
      const data = Object.fromEntries(new FormData(form));
      for (const key of ["vat", "valid", "followUpDays"]) data[key] = Number(data[key]);
      data.logo = logo;
      if (!data.services.trim()) data.services = sectors[data.industry].work;
      submit.disabled = true;
      try {
        if (edit) {
          if (!(await writes.flush())) throw Error(space.error);
          await updateProfile(space, data);
          if (!space.persist) space.dirty = true;
          activate(space);
        } else {
          const next = await createSpace(data, data.storage === "local", restored?.tools || {});
          if (!next.persist) next.dirty = true;
          activate(next);
        }
        toast(
          edit
            ? "Business profile updated"
            : restored
              ? "Backup restored as a separate profile"
              : "Workspace ready",
        );
      } catch (e) {
        error(warn, e);
        submit.disabled = false;
      }
    };
  }

  function skill(id) {
    const p = space.profile;
    const title = catalog[id].name;
    formModal(
      "Connect my AI",
      `<div class="row"><span class="tool-icon ${id}">${icon(catalog[id].icon, 20)}</span><h3>${esc(title)}</h3></div>
    <p>Copy the instructions into a new chat in <a class="coach-chat" target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/">ChatGPT</a>, <a class="coach-chat" target="_blank" rel="noopener noreferrer" href="https://claude.ai/new">Claude</a> or your preferred assistant. You choose what to share. No account is linked.</p>
    <div class="coach-choices" role="group" aria-label="Choose AI help">
      <button data-onboard aria-pressed="true">Guide me step by step</button><button data-task aria-pressed="false">Help with this task</button>
    </div>
    <p class="notice" data-biz-example>${esc(directions[id])}</p>
    <label class="field" data-biz-input hidden>Optional redacted example<textarea rows="3" maxlength="4000" id="biz-data" placeholder="Remove names, phone numbers, account details and personal information first."></textarea></label>
    <div class="row"><button class="btn primary" data-copy-ai>${profileIcon("copy")} Copy prompt</button><button class="btn" data-file-ai>${profileIcon("download")} Save instructions</button></div>
    <p class="hint">This prompt uses your industry and language. It leaves out names, logos, prices and records. Anything you type in the optional box is included.</p>
    <details class="coach-detail"><summary>Review prompt</summary><textarea aria-label="Business AI prompt" id="biz-prompt" readonly rows="8"></textarea></details>
    <p class="hint">${esc(p.industryName)} · ${esc(sectors[p.industry].check[Object.keys(catalog).indexOf(id)])}</p>`,
    );
    let guide = true;
    const txt = $("#biz-data"),
      out = $("#biz-prompt");
    const draw = () => {
      out.value = businessPrompt(id, p, guide, txt.value);
      $("[data-biz-input]").hidden = guide;
      $("[data-biz-example]").textContent = guide ? directions[id] : aiSteps[id];
      $("[data-onboard]").setAttribute("aria-pressed", String(guide));
      $("[data-task]").setAttribute("aria-pressed", String(!guide));
    };
    draw();
    $("[data-onboard]").onclick = () => {
      guide = true;
      draw();
    };
    $("[data-task]").onclick = () => {
      guide = false;
      draw();
    };
    txt.oninput = draw;
    $("[data-copy-ai]").onclick = () => copy(out.value);
    $("[data-file-ai]").onclick = () => download("cogniz-" + id + "-" + p.industry + ".txt", out.value);
  }
  return {
    get open() {
      return !!space && !paused;
    },
    get exists() {
      return !!space;
    },
    render,
    skill,
    help(id) {
      formModal(
        "How it works",
        `<h3>${esc(catalog[id].name)}</h3><p>${esc(directions[id])}</p><p class="notice">${esc(sectors[space.profile.industry].check[Object.keys(catalog).indexOf(id)])}.</p><p>Use My business to edit your profile or keep a private backup. Check all work before you send it. No messages or payments are sent automatically.</p><button class="btn primary" data-guide-business>Connect my AI</button>`,
      );
      $("[data-guide-business]").onclick = () => skill(id);
    },
    begin() {
      if (space) {
        paused = false;
        onChange(false);
        return;
      }
      chooser();
    },
    async resume() {
      let id;
      try {
        id = sessionStorage.getItem(sessionKey);
      } catch {}
      if (!id) return;
      const ticket = ++step;
      try {
        const prior = await readProfile(id);
        if (ticket === step && !dialog.open) activate(prior);
      } catch {
        remembered(null);
      }
    },
    context(id) {
      const currentWriter = writes;
      return {
        profile: space.profile,
        saved: space.tools[id] || null,
        save(data) {
          if (currentWriter === writes) currentWriter.save(id, data);
        },
        pending(active) {
          if (currentWriter !== writes || unfinished.has(id) === active) return;
          if (active) unfinished.add(id);
          else unfinished.delete(id);
          state();
        },
        edit: () => editor(true),
      };
    },
  };
}
