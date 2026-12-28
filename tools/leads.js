import { age, cleanText, mountRegister, registerColumns, shiftDate, todaySA } from "./register.js";

const today = todaySA();
const date = (days) => shiftDate(today, days);
export const sampleCSV = [
  "name,email,phone,enquiry,last_contact,status,do_not_contact,next_follow_up,language",
  "Thandi Mokoena,thandi@example.com,010 000 0181,office signage," + date(-9) + ",open,no,,en",
  "Willem Smit,willem@example.com,,tuinonderhoud," + date(-5) + ",quoted,no,,af",
  "T. Mokoena,,27 10 000 0181,office signage," + date(-12) + ",new,no,,en",
  "Ravi Naidoo,ravi@example.com,,shop fitting," + date(-1) + ",open,no,,en",
  "Anele Dube,anele@example.com,,catering," + date(-18) + ",won,no,,en",
  "Mia Nel,mia@example.com,,landscaping," + date(-8) + ",open,yes,,en",
  "Lee Adams,lee@example.com,,roof repair," + date(-8) + ",open,no," + date(2) + ",en",
].join("\n");

const lower = (value) => cleanText(value).toLowerCase();
const statusKey = (value) => lower(value).replace(/[-_/\s]+/g, " ");
const active = new Set([
  "open",
  "new",
  "quoted",
  "pending",
  "contacted",
  "in progress",
  "follow up",
  "enquiry",
  "lead",
  "qualified",
  "nuut",
  "gekwoteer",
  "opvolg",
  "navraag",
  "gekontak",
]);
const closed = new Set([
  "closed",
  "won",
  "lost",
  "closed won",
  "closed lost",
  "cancelled",
  "canceled",
  "resolved",
  "converted",
  "customer",
  "archived",
  "gesluit",
  "gewen",
  "verloor",
  "gekanselleer",
  "afgehandel",
]);
const blocked = new Set([
  "do not contact",
  "opt out",
  "opted out",
  "unsubscribed",
  "unsubscribe",
  "dnc",
  "blocked",
  "no contact",
  "moenie kontak nie",
  "uitgeteken",
  "geblokkeer",
]);
const optOut = new Set(["yes", "true", "y", "1", "x", "ja", "j", "waar", ...blocked]);
const optIn = new Set(["", "no", "false", "n", "0", "nee", "onwaar"]);
const exclusionFields = [
  "do_not_contact",
  "dnc",
  "opt_out",
  "do_not_call",
  "do_not_email",
  "no_contact",
  "do_not_message",
  "unsubscribed",
  "unsubscribe",
  "opted_out",
  "optout",
  "email_opt_out",
  "email_opted_out",
  "sms_opt_out",
  "whatsapp_opt_out",
  "marketing_opt_out",
  "blocked",
  "moenie_kontak_nie",
  "uitgeteken",
  "geblokkeer",
];
const permissionFields = [
  "consent",
  "contact_consent",
  "permission_to_contact",
  "opt_in",
  "opted_in",
  "toestemming",
];

// Honour every exclusion column, including when one row contains conflicting preferences.
function contactPreference(entry) {
  const excluded = exclusionFields.map((field) => statusKey(entry[field]));
  const permission = permissionFields
    .filter((field) => Object.hasOwn(entry, field))
    .map((field) => statusKey(entry[field]));
  if (excluded.some((flag) => optOut.has(flag)) || permission.some((flag) => optIn.has(flag))) return "hold";
  if (
    excluded.some((flag) => !optIn.has(flag)) ||
    permission.some((flag) => !["yes", "y", "true", "1", "ja", "j", "waar"].includes(flag))
  )
    return "check";
  return "unflagged";
}

export function normalisePhone(value) {
  let raw = cleanText(value)
    .replace(/^'(?=\+)/, "")
    .replace(/[().\s-]/g, "");
  if (raw.startsWith("00")) raw = "+" + raw.slice(2);
  if (/^\+?270?[1-9]\d{8}$/.test(raw)) return "+27" + raw.slice(-9);
  if (/^0[1-9]\d{8}$/.test(raw)) return "+27" + raw.slice(1);
  if (raw.startsWith("+27")) return "";
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : "";
}

function contact(entry, index, asOf) {
  const email = lower(entry.email);
  const phone = normalisePhone(entry.phone);
  const keys = [];
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) keys.push("mail:" + email);
  if (phone) keys.push("tel:" + phone);
  const date = cleanText(entry.last_contact);
  const follow = cleanText(entry.next_follow_up);
  const days = age(date, asOf);
  return {
    index,
    keys,
    name: cleanText(entry.name) || "Unnamed enquiry",
    detail: keys[0]?.slice(keys[0].indexOf(":") + 1) || "No valid email or phone",
    contact: keys[0]?.slice(keys[0].indexOf(":") + 1),
    topic: cleanText(entry.enquiry),
    lang: lower(entry.language).startsWith("af") ? "af" : "en",
    status: statusKey(entry.status),
    preference: contactPreference(entry),
    date,
    days,
    follow,
    scheduled: age(follow, asOf),
    context: [entry.enquiry, date && "Last contact " + date, follow && "Follow up " + follow]
      .filter(Boolean)
      .join(" · "),
    measure:
      days === null || days < 0
        ? "Check date"
        : days === 0
          ? "Today"
          : days + (days === 1 ? " day" : " days"),
    ready: false,
  };
}

// Join connected email and phone matches before deciding which rows can be contacted.
function groupContacts(records) {
  const root = records.map((r) => r.index);
  const seen = new Map(),
    groups = new Map();
  function find(i) {
    while (root[i] !== i) {
      root[i] = root[root[i]];
      i = root[i];
    }
    return i;
  }
  for (const row of records) {
    for (const key of row.keys) {
      if (seen.has(key)) root[find(row.index)] = find(seen.get(key));
      else seen.set(key, row.index);
    }
  }
  for (const row of records) {
    const id = find(row.index);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups.values();
}

function groupHold(group, threshold) {
  const any = (predicate) => group.some(predicate);
  if (any((r) => r.preference === "hold" || blocked.has(r.status))) {
    return [
      "Do not contact",
      "An opt-out or unconfirmed permission applies to every record sharing this email or phone. Leave this contact out of your follow-up.",
    ];
  }
  if (any((r) => closed.has(r.status))) {
    return [
      "Closed",
      "A matching record is closed, lost or already converted. Check the history before reopening it.",
    ];
  }
  if (any((r) => r.preference === "check" || !active.has(r.status))) {
    return [
      "Check status",
      "Check the contact preference and sales status on every matching record. Use yes or no for do_not_contact.",
    ];
  }
  if (any((r) => !r.keys.length))
    return [
      "Missing contact",
      "Add a valid email or phone, including the country code for international numbers.",
    ];
  if (any((r) => r.days === null || r.days < 0 || (r.follow && r.scheduled === null))) {
    return [
      "Check dates",
      "Each record needs a valid last contact date on or before the review date. Use YYYY-MM-DD.",
    ];
  }
  if (any((r) => r.scheduled < 0)) return ["Scheduled", "A later follow-up is booked. Wait until that date."];
  if (group[0].days < threshold)
    return ["Too recent", "The latest contact is inside your waiting period. Check again later."];
  return null;
}

export function analyseLeads(records, asOf = todaySA(), threshold = 3) {
  const rows = records.map((entry, index) => contact(entry, index, asOf));
  for (const group of groupContacts(rows)) {
    group.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || b.index - a.index);
    const hold = groupHold(group, threshold);
    const first = group[0];
    for (const row of group) {
      row.duplicate = row !== first;
      if (hold) [row.reason, row.explain] = hold;
      else if (row.duplicate) {
        row.reason = "Duplicate";
        row.explain =
          "This email or phone matches " + first.name + ". Only the latest record is in the draft list.";
      } else {
        row.reason = "Follow up";
        row.ready = true;
      }
    }
    if (group.length > 1) first.context += " · " + group.length + " matching records";
  }
  return rows.sort((a, b) => Number(b.ready) - Number(a.ready) || (b.days ?? -1) - (a.days ?? -1));
}

export function followUp(row, lang) {
  const name = row.name === "Unnamed enquiry" ? "" : " " + row.name;
  if (lang === "af") {
    return (
      "Hallo" +
      name +
      ",\n\nEk wil net hoor of ek nog kan help met julle navraag" +
      (row.topic ? " oor " + row.topic : "") +
      ". Is daar iets wat ek vir julle kan uitklaar?\n\nLaat weet gerus as julle reeds reggekom het. Dan sluit ek die navraag af. Dankie!"
    );
  }
  return (
    "Hi" +
    name +
    ",\n\nI’m following up on your enquiry" +
    (row.topic ? " about " + row.topic : "") +
    ". Is there anything I can clarify for you?\n\nIf you’ve already sorted it out, just let me know and I’ll close the enquiry. Thanks!"
  );
}

// Keep exclusions when a later CRM export omits the corresponding flags or contacts.
// Use only exact email/phone pairs for matching. Partial overlaps must retain the
// previous connection to other contacts so the group remains suppressed.
export function preserveLeadExclusions(previous, incoming) {
  const result = incoming.slice();
  const byKey = new Map();
  const key = (row) => JSON.stringify([lower(row.email), normalisePhone(row.phone) || lower(row.phone)]);
  result.forEach((row, i) => byKey.set(key(row), i));
  const contacts = previous.map((row, i) => contact(row, i, today));
  for (const group of groupContacts(contacts)) {
    // A missing bridge between an email and a phone can otherwise undo a prior opt-out.
    if (!group.some((r) => r.preference !== "unflagged" || blocked.has(r.status))) continue;
    for (const record of group) {
      const old = previous[record.index];
      const flag = blocked.has(record.status) ? "hold" : record.preference;
      const id = key(old);
      const match = byKey.get(id);
      if (match === undefined) {
        byKey.set(id, result.length);
        result.push(old);
        continue;
      }
      if (flag === "unflagged") continue;
      const row = result[match];
      const current = contactPreference(row);
      if (current === "hold" || blocked.has(statusKey(row.status))) continue;
      const preference = flag === "hold" ? "yes" : "unknown";
      result[match] = { ...row, do_not_contact: preference };
    }
  }
  return result;
}

function validateLead(entry, asOf) {
  if (!entry.name) throw Error("Enter a name for this enquiry.");
  if (!entry.email && !entry.phone) throw Error("Enter an email or phone number.");
  if (entry.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.email)) throw Error("Check the email address.");
  if (entry.phone && !normalisePhone(entry.phone))
    throw Error("Check the phone number. Include the country code for numbers outside South Africa.");
  const elapsed = age(entry.last_contact, asOf);
  if (elapsed === null || elapsed < 0) throw Error("Last contact must be on or before the review date.");
  if (entry.next_follow_up && age(entry.next_follow_up, asOf) === null)
    throw Error("Check the next follow-up date.");
}

export const leadSpec = {
  label: "lead",
  blankHint:
    "Add one enquiry or import your leads. Include closed enquiries and opt-outs so matching contacts stay on hold.",
  fields: [
    ["name", "Customer name", "text", true],
    ["enquiry", "Product or service", "text"],
    ["email", "Customer email", "email"],
    ["phone", "Phone number", "tel"],
    ["last_contact", "Last contact", "date", true],
    ["next_follow_up", "Next follow-up", "date"],
    [
      "status",
      "Lead status",
      [
        ["open", "Open"],
        ["quoted", "Quoted"],
        ["won", "Won"],
        ["lost", "Lost"],
        ["closed", "Closed"],
      ],
      true,
    ],
    [
      "do_not_contact",
      "Contact preference",
      [
        ["unknown", "Unconfirmed · hold"],
        ["no", "Permission confirmed"],
        ["yes", "Do not contact"],
      ],
      true,
    ],
  ],
  validate: validateLead,
  prepare(entry) {
    // A new business export with no preference information needs a human check.
    if ([...permissionFields, ...exclusionFields].some((field) => cleanText(entry[field]))) return entry;
    return { ...entry, do_not_contact: "unknown" };
  },
  protect: preserveLeadExclusions,
  entryHint:
    "Supply an email or a phone number. Confirm permission before following up. An opt-out on any matching record blocks the whole group.",
  id: "leads",
  title: "Enquiry register",
  draftTitle: "Follow-up draft",
  noun: "records",
  sampleCSV,
  threshold: 3,
  required: registerColumns.leads,
  aliases: {
    customer: "name",
    naam: "name",
    klient: "name",
    klant: "name",
    client: "name",
    contact_name: "name",
    mobile: "phone",
    foon: "phone",
    telefoon: "phone",
    selfoon: "phone",
    selfoonnommer: "phone",
    telefoonnommer: "phone",
    phone_number: "phone",
    whatsapp: "phone",
    email_address: "email",
    e_pos: "email",
    e_posadres: "email",
    e_mail: "email",
    epos: "email",
    topic: "enquiry",
    navraag: "enquiry",
    inquiry: "enquiry",
    service: "enquiry",
    last_contacted: "last_contact",
    laaste_kontak: "last_contact",
    laas_gekontak: "last_contact",
    volgende_opvolg: "next_follow_up",
    taal: "language",
    last_contact_date: "last_contact",
    lang: "language",
  },
  importGuide:
    "Use name, email or phone, last_contact (YYYY-MM-DD) and status (open, quoted, new, nuut or gekwoteer). Closed and won records stay on hold. Map all exclusions to do_not_contact (yes/no or ja/nee). Check consent and opt-outs across your entire list. Optional fields include next_follow_up, enquiry and language (en or af).",
  ruleNote:
    "Matching emails or phone numbers share a contact history. Any opt-out or closed record holds the whole group.",
  draftNote:
    "Confirm you have permission to reply and check the latest conversation. Only mark a contact after you reach out yourself.",
  clearText: "No follow-ups are due. Select a record to see what held it back.",
  analyse: analyseLeads,
  compose: followUp,
  summary: (rows, ready) => [
    ["Follow-ups due", ready.length],
    ["Duplicate records", rows.filter((r) => r.duplicate).length],
  ],
  sentLabel: "Mark contacted",
  sent: {
    feedback: (row) => row.name + " recorded as contacted.",
    apply: (record, row, day) => ({ ...record, last_contact: day, next_follow_up: "" }),
  },
};

export function mount(root, ui) {
  return mountRegister(root, ui, leadSpec);
}
