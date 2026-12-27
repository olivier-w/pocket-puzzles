/** Builds the site into dist/, along with the service worker that lets it open with no connection. */
import { cp, readdir, rm } from "node:fs/promises";

const out = "dist";
await rm(out, { recursive: true, force: true });
const built = await Bun.build({ entrypoints: ["./index.html"], outdir: out, minify: true, publicPath: "./", define: { __OFFLINE__: "true" } });
if (!built.success) { console.error(...built.logs); process.exit(1); }
await cp("static", out, { recursive: true });

// Load the stylesheet without holding up the first paint, so the loading screen shows at once.
const html = await Bun.file(`${out}/index.html`).text(), sheet = `<link rel="stylesheet" `;
if (!html.includes(sheet)) throw new Error("No stylesheet link found in the built page");
await Bun.write(`${out}/index.html`, html.replace(sheet, `${sheet}media="print" onload="this.media='all'" `).replace("</head>", `<link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./icon-180.png"><link rel="icon" href="./icon-192.png"></head>`));

const files = (await readdir(out, { recursive: true })).map(f => f.replaceAll("\\", "/")).sort();
const hash = new Bun.CryptoHasher("sha256");
for (const f of files) hash.update(f).update(await Bun.file(`${out}/${f}`).bytes());
// The worker's own code counts too, so changing how it saves things also makes a new version.
const worker = await Bun.file("src/sw.js").text(), version = hash.update(worker).digest("hex").slice(0, 10);
const list = ["./", ...files.filter(f => f !== "index.html").map(f => `./${f}`)];
await Bun.write(`${out}/sw.js`, worker.replace("__VERSION__", version).replace(`["__FILES__"]`, JSON.stringify(list)));
console.log(`Built version ${version}: ${list.length} files saved for offline play`);
