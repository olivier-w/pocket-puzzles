import { networkInterfaces } from "node:os";
import page from "./index.html";

// Only this computer can reach the page unless you pass --lan (used by `bun run phone`).
const lan = process.argv.includes("--lan");
const server = Bun.serve({ hostname: lan ? "0.0.0.0" : "127.0.0.1", port: Number(process.env.PORT ?? 4173), routes: { "/": page }, development: { hmr: false, console: false } });
console.log(`This computer: http://localhost:${server.port}`);
if (lan) for (const n of Object.values(networkInterfaces()).flat()) if (n?.family === "IPv4" && !n.internal) console.log(`Phone on the same Wi-Fi: http://${n.address}:${server.port}`);
