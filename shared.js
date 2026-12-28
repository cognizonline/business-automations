export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const money = (num) =>
  "R" + Number(num).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function csv(rows) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          let s = String(value ?? "");
          if (
            typeof value !== "number" &&
            /^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+@\-\uFF1D\uFF0B\uFF0D\uFF20])/.test(s)
          )
            s = "'" + s;
          return /[",;\t\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
        })
        .join(","),
    )
    .join("\r\n");
}

export function parseCSV(source) {
  if (typeof source !== "string" || source.length > 5_000_000)
    throw new Error("Choose a text or CSV file under 5 MB.");
  const text = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\n+/, "");
  const first = text.split("\n", 1)[0].replace(/"(?:[^"]|"")*"/g, "");
  const count = (ch) => first.split(ch).length - 1;
  const sep = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  const out = [];
  let row = [],
    field = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? "\n";
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (ch === sep || ch === "\n") {
      row.push(field);
      closed = false;
      field = "";
      if (row.length > 200) throw new Error("Too many columns. Check the separator.");
      if (ch === "\n") {
        if (row.some((cell) => cell.trim())) out.push(row);
        row = [];
      }
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed && ch === " ") continue;
    else if (closed || ch === '"')
      throw new Error("Check the quotation marks on row " + (out.length + 1) + ".");
    else field += ch;
  }
  if (quoted) throw new Error("Missing closing quotation mark in your CSV.");
  return out;
}

export function download(filename, content, type = "text/plain;charset=utf-8") {
  const link = document.createElement("a");
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Compare parsed backup data to a tool's normalised snapshot. Object key order
// is immaterial, but missing properties, extra fields and reordered rows matter.
export function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== b.length) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameData(a[key], b[key]))
  );
}
