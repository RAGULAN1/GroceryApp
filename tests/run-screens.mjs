// npm run test:screens
// Opens the app's real screens in Microsoft Edge (or Chrome) without a window, against the Firestore emulator.
// Nothing goes to the live database: the browser can reach only this computer (see tests/setup/browser.mjs).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emulatorHost, isFree, root, stop, stopEmulator } from "./setup/start-emulator.mjs";

const BROWSERS = ["Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"].flatMap((p) => [process.env["ProgramFiles(x86)"], process.env.ProgramFiles].filter(Boolean).map((d) => join(d, p)));
const exe = process.env.KV_BROWSER || BROWSERS.find((p) => existsSync(p));
if (!exe) stop("Microsoft Edge or Google Chrome was not found. Set KV_BROWSER to the browser's file.");

const children = [];
// Windows: the whole family of a program has to be closed, not only the first one
const close = (c) => (process.platform === "win32" ? spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" }) : c.kill());
process.on("exit", () => children.forEach(close));

// the website, built as it is now
const webPort = await isFree(0);
let webLog = "";
const web = spawn(process.execPath, ["node_modules/expo/bin/cli", "start", "--web", "--no-dev", "--port", String(webPort)], { cwd: root, env: { ...process.env, CI: "1", EXPO_OFFLINE: "1", EXPO_NO_TELEMETRY: "1", BROWSER: "none" } });
children.push(web);
for (const s of [web.stdout, web.stderr]) s.on("data", (d) => (webLog += d));

// the browser, with its own empty profile
const profile = mkdtempSync(join(tmpdir(), "kv-browser-"));
children.push(spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-web-security", "--disable-gpu", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "--window-size=1200,1600", "about:blank"], { stdio: "ignore" }));

const until = async (what, fn, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 300))) {
    const v = await fn().catch(() => null);
    if (v) return v;
  }
  return stop(`${what} did not start.\n${webLog.slice(-3000)}`);
};
const cdp = await until("The browser", async () => {
  const [port, path] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").trim().split(/\s+/);
  return path && `ws://127.0.0.1:${port}${path}`;
}, 30_000);
const site = `http://127.0.0.1:${webPort}`;
await until("The website", async () => {
  const html = await (await fetch(`${site}/about`, { signal: AbortSignal.timeout(170_000) })).text();
  const js = html.match(/<script src="([^"]+\.bundle[^"]*)"/)?.[1];
  return js && (await fetch(new URL(js, site), { signal: AbortSignal.timeout(170_000) })).ok; // ready before the first test
}, 180_000);

const only = process.argv.slice(2);
const files = readdirSync(join(root, "tests", "screens")).filter((f) => f.endsWith(".test.mjs") && (!only.length || only.some((o) => f.includes(o)))).map((f) => `tests/screens/${f}`);
const tests = spawn(process.execPath, ["--import", "./tests/setup/register.mjs", "--test", "--test-concurrency=1", ...files], { cwd: root, stdio: "inherit", env: { ...process.env, TZ: "Asia/Kolkata", NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, KV_EMULATOR: emulatorHost, KV_SITE: site, KV_CDP: cdp } });
const code = await new Promise((r) => tests.once("exit", (c) => r(c ?? 1)));
children.splice(0).forEach(close);
await stopEmulator();
await new Promise((r) => setTimeout(r, 500));
try {
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
} catch {} // the browser still holds a file: Windows cleans its temp folder itself
process.exit(code);
