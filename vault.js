import { sectors, toolNames } from "./templates.js";
import { validateQuoteBackup } from "./tools/quote.js";
import { validateRegisterBackup } from "./tools/register.js";
import { validateReceiptBackup } from "./tools/receipts.js";
import { validateEnquiryBackup } from "./tools/enquiry.js";

const plain = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const idOK = (id) => typeof id === "string" && /^[a-f\d-]{24,48}$/.test(id);
const check = (
  ok,
  message = "This is not a valid Cogniz business backup. Your existing work is unchanged.",
) => {
  if (!ok) throw Error(message);
};
const word = (v, n) => {
  check(typeof v === "string" && v.length <= n);
  return v.trim();
};
const num = (n, min, max, whole = true) => {
  check(
    typeof n === "number" && Number.isFinite(n) && n >= min && n <= max && (!whole || Number.isInteger(n)),
  );
  return n;
};
export function profileFor(p) {
  check(plain(p) && typeof p.industry === "string" && Object.hasOwn(sectors, p.industry));
  const sector = sectors[p.industry];
  const name = word(p.name, 80);
  check(name, "Enter your business name.");
  check(p.language === "en" || p.language === "af");
  check(
    typeof p.logo === "string" &&
      (!p.logo ||
        (p.logo.length <= 600000 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z\d+/]+=*$/u.test(p.logo))),
    "Choose a smaller PNG or JPEG logo.",
  );
  const vat = num(p.vat, 0, 100, false);
  check(Math.abs(vat * 100 - Math.round(vat * 100)) < 1e-6);
  return {
    name,
    industry: p.industry,
    industryName: sector.name,
    services: word(p.services, 400),
    contact: word(p.contact, 140),
    logo: p.logo,
    language: p.language,
    vat,
    valid: num(p.valid, 1, 365),
    terms: word(p.terms, 600),
    followUpDays: num(p.followUpDays, 1, 365),
    rates: sector.rates.map(([code, item, unit]) => ({ code, item, unit, price: 0 })),
    expenseCategories: [...sector.costs],
  };
}

const format = "cogniz-business-v1";
function inspect(value, depth = 0) {
  check(depth <= 14);
  if (value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value))
    return;
  if (Array.isArray(value)) {
    check(value.length <= 20000);
    for (const item of value) inspect(item, depth + 1);
    return;
  }
  check(plain(value));
  for (const [key, entry] of Object.entries(value)) {
    check(key !== "__proto__" && key !== "prototype" && key !== "constructor");
    inspect(entry, depth + 1);
  }
}
export const backupLimit = 48 * 1024 * 1024;
const invalidSize = "Choose a Cogniz backup under 48 MB. Your existing profiles are unchanged.";
export function readBackup(json) {
  check(
    typeof json === "string" &&
      json.length <= backupLimit &&
      new TextEncoder().encode(json).length <= backupLimit,
    invalidSize,
  );
  let body;
  try {
    body = JSON.parse(json.replace(/^\uFEFF/, ""));
  } catch {
    throw Error("Choose the JSON file from Download backup.");
  }
  check(plain(body) && body.format === format && plain(body.tools));
  const profile = profileFor(body.profile);
  inspect(body.tools);
  for (const [k, t] of Object.entries(body.tools)) {
    check(toolNames.includes(k) && plain(t));
    if (k === "invoice" || k === "leads") {
      validateRegisterBackup(k, t);
    }
    if (k === "quote") validateQuoteBackup(t);
    if (k === "enquiry") validateEnquiryBackup(t);
    if (k === "receipts") validateReceiptBackup(t);
  }
  return { profile, tools: body.tools };
}
export function backupOf(space) {
  const json = JSON.stringify({
    format,
    exported: new Date().toISOString(),
    profile: space.profile,
    tools: space.tools,
  });
  readBackup(json);
  return json;
}
const nonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, "0")).join("");
const names = ["profile", ...toolNames];
export function newSpace(profile, persist, tools = {}) {
  return { id: nonce(), profile: profileFor(profile), persist, tools, token: null, updated: Date.now() };
}
const unavailable =
  "Local saving is unavailable in this browser. Choose This session only or open in a regular desktop browser.";
const conflict =
  "This profile changed in another tab. Save a backup of this tab before reopening the latest copy.";
const storageError = "Could not save on this device. Download a backup now and check available storage.";
function openStore() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("cogniz-business-workspaces-v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("entries");
    req.onblocked = req.onerror = () => reject(Error(unavailable));
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  }).catch(() => {
    throw Error(unavailable);
  });
}
let instance;
async function store() {
  if (!instance)
    instance = openStore().catch((e) => {
      instance = null;
      throw e;
    });
  return instance;
}
// Profile metadata and each tool have separate keys. Saving an edited draft never
// serialises another tool's ledger. Check the prior revision inside the transaction.
async function write(space, changes, remove = false) {
  const db = await store();
  const key = space.id + "/profile";
  const token = nonce();
  const updated = Date.now();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("entries", "readwrite");
    const s = tx.objectStore("entries");
    const get = s.get(key);
    let reason = storageError;
    get.onsuccess = () => {
      if ((get.result?.token ?? null) !== space.token) {
        reason = conflict;
        tx.abort();
        return;
      }
      try {
        if (remove) {
          names.forEach((name) => s.delete(space.id + "/" + name));
        } else {
          s.put({ id: space.id, token, updated, profile: space.profile }, key);
          for (const tool of changes) s.put(space.tools[tool], space.id + "/" + tool);
        }
      } catch {
        tx.abort();
      }
    };
    tx.onabort = () => reject(Error(reason));
    tx.oncomplete = () => {
      space.updated = updated;
      space.token = token;
      resolve();
    };
  });
}
export async function listProfiles() {
  const db = await store();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("entries", "readonly");
    const s = tx.objectStore("entries");
    const rows = [];
    const cursor = s.openKeyCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      if (String(c.key).endsWith("/profile")) {
        const get = s.get(c.key);
        get.onsuccess = () => {
          try {
            const x = get.result;
            if (idOK(x.id)) rows.push({ id: x.id, updated: x.updated, profile: profileFor(x.profile) });
          } catch {}
        };
      }
      c.continue();
    };
    tx.oncomplete = () => resolve(rows.sort((a, b) => b.updated - a.updated));
    tx.onabort = () => reject(Error(unavailable));
  });
}
export async function readProfile(id) {
  check(idOK(id));
  const db = await store();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("entries", "readonly");
    const s = tx.objectStore("entries");
    const all = {};
    names.forEach((name) => {
      const get = s.get(id + "/" + name);
      get.onsuccess = () => {
        if (get.result) all[name] = get.result;
      };
    });
    tx.onabort = () => reject(Error(unavailable));
    tx.oncomplete = () => {
      try {
        const { profile: meta, ...tools } = all;
        check(meta?.id === id, "This profile is no longer on this device.");
        resolve({ ...meta, profile: profileFor(meta.profile), persist: true, tools });
      } catch (e) {
        reject(e);
      }
    };
  });
}

export async function createSpace(profile, persist, tools = {}) {
  const space = newSpace(profile, persist, tools);
  if (persist) await write(space, Object.keys(tools));
  return space;
}
export async function updateProfile(space, profile) {
  const next = { ...space, profile: profileFor(profile) };
  if (space.persist) await write(next, []);
  Object.assign(space, next);
}
export async function forgetProfile(space) {
  if (space.persist) await write(space, [], true);
}
export function writer(space, notify) {
  let active = null;
  const changed = new Set();
  async function drain() {
    while (changed.size) {
      const keys = [...changed];
      changed.clear();
      try {
        await write(space, keys);
        space.error = "";
      } catch (e) {
        keys.forEach((k) => changed.add(k));
        space.error = e.message || storageError;
        break;
      }
    }
    active = null;
    notify();
  }
  return {
    save(id, data) {
      if (!toolNames.includes(id)) throw Error("Unknown workspace tool.");
      space.tools[id] = data;
      if (!space.persist) {
        space.dirty = true;
        notify();
        return;
      }
      changed.add(id);
      if (!active && !space.error) {
        active = drain();
        notify();
      }
    },
    get busy() {
      return !!active;
    },
    async flush() {
      if (active) await active;
      return !space.error;
    },
  };
}
