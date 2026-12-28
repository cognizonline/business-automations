import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { extname, resolve } from "node:path";
import { realpathSync } from "node:fs";
const here = fileURLToPath(new URL(".", import.meta.url));
const pack = process.argv.includes("--pack");
const dir = realpathSync(resolve(here, pack ? "." : "../dist"));
const port = Number(process.env.PORT || (pack ? 9521 : 9520));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".txt": "text/plain",
  ".md": "text/plain",
};
const server = createServer(async (req, res) => {
  try {
    if (!["GET", "HEAD"].includes(req.method)) throw Error();
    const pathname = req.url.split("?")[0];
    const file =
      pathname === "/"
        ? "index.html"
        : pathname === "/challenge/"
          ? "challenge/index.html"
          : pathname.slice(1);
    if (
      !/^(?:(?:challenge\/)?index\.html|play\.(?:js|css)|(?:assets|packs)\/(?:ocr\/)?[a-zA-Z0-9_.-]+)$/.test(
        file,
      )
    )
      throw Error();
    const mime = types[extname(file)];
    if (!mime) throw Error();
    const data = await readFile(resolve(dir, file));
    res.writeHead(200, {
      "content-type": mime,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("File not found");
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log("Cogniz local playground at http://127.0.0.1:" + server.address().port + "/"),
);
