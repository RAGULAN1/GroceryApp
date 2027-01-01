// Starts the Firestore emulator on this computer with firestore.rules. Used by npm run test:rules and test:screens.
// Nothing goes to the live database. To try other rules: set KV_RULES to another rules file.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const root = resolve(import.meta.dirname, "..", "..");
export const stop = (msg) => {
  console.error(msg);
  process.exit(1);
};

const folder = process.env.FIREBASE_EMULATORS_PATH || join(homedir(), ".cache", "firebase", "emulators");
const jar = existsSync(folder) && readdirSync(folder).filter((f) => /^cloud-firestore-emulator-v.*\.jar$/.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).pop();
if (!jar) stop(`The Firestore emulator is not on this computer (${folder}). Get it once with: firebase setup:emulators:firestore`);

/** This port, or any free one for 0; 0 when it is busy. */
export const isFree = (port) => new Promise((ok) => {
  const s = createServer().once("error", () => ok(0)).once("listening", () => {
    const p = s.address().port;
    s.close(() => ok(p));
  });
  s.listen(port, "127.0.0.1");
});
const wanted = JSON.parse(readFileSync(join(root, "firebase.json"), "utf8")).emulators.firestore.port;
const rules = process.env.KV_RULES ? resolve(process.env.KV_RULES) : join(root, "firestore.rules");
const work = mkdtempSync(join(tmpdir(), "kv-emulator-")); // the emulator's own log files go here

let emulator;
process.on("exit", () => emulator?.kill());
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));

/** Starts the emulator on this port. "" = running, else what it said. */
async function start(port) {
  let log = "";
  let gone = false;
  emulator = spawn("java", ["-jar", join(folder, jar), "--host", "127.0.0.1", "--port", String(port), "--rules", rules], { cwd: work });
  emulator.stdout.on("data", (d) => (log += d));
  emulator.stderr.on("data", (d) => (log += d));
  emulator.once("error", (e) => { log += e.message; gone = true; });
  emulator.once("exit", () => (gone = true));
  for (const until = Date.now() + 60_000; !gone && Date.now() < until; await new Promise((r) => setTimeout(r, 150)))
    if (/server is now running/i.test(log)) return ""; // this emulator's own message, not another one on the same port
  return log || "No answer in 60 seconds.";
}

let port = (await isFree(wanted)) || (await isFree(0)); // another program uses the port: take any free one
let problem = await start(port);
for (let i = 0; i < 3 && /BindException/.test(problem); i++) problem = await start((port = await isFree(0))); // busy after all
if (problem) stop(`The emulator did not start.\n${problem}`);

export const emulatorHost = `127.0.0.1:${port}`;
export async function stopEmulator() {
  const ended = new Promise((r) => emulator.once("exit", r));
  emulator.kill();
  await ended;
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
