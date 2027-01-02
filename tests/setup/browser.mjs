// Opens one screen of the app in the test browser and works it like a person: read, tap, type.
// In the page, calls to Firestore go to the emulator; logins and notifications get a ready answer; all else is refused.
import { Buffer } from "node:buffer";
import { writeFileSync } from "node:fs";
import { afterEach } from "node:test";
import { PROJECT, tokenOf } from "./emulator.mjs";

const SITE = process.env.KV_SITE;
const CDP = process.env.KV_CDP;
const EMULATOR = process.env.KV_EMULATOR;
if (!SITE || !CDP) throw new Error("Run these tests with: npm run test:screens");

const inPage = (project, emulator) => {
  const real = window.fetch.bind(window);
  const swap = (s) => s.replaceAll("projects/kadai-veedhi/", `projects/${project}/`);
  const json = (o) => new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json" } });
  window.kvCalls = []; // writes sent to the database
  window.kvRefused = [];
  window.kvAlerts = [];
  window.kvOpened = [];
  window.fetch = async (input, init = {}) => {
    const u = new URL(typeof input === "string" ? input : input.url || String(input), location.href);
    if (u.hostname === "firestore.googleapis.com") {
      const body = typeof init.body === "string" ? swap(init.body) : init.body;
      if (init.method && !/:runQuery/.test(u.pathname)) window.kvCalls.push(`${init.method} ${u.pathname} ${body || ""}`);
      return real(swap(`http://${emulator}${u.pathname}${u.search}`), { ...init, body });
    }
    if (u.hostname === "securetoken.googleapis.com") {
      const t = new URLSearchParams(String(init.body)).get("refresh_token");
      return json({ id_token: t, refresh_token: t, expires_in: "3600" });
    }
    if (/^kadai-push\./.test(u.hostname)) {
      // a test may set the server's answers: storage.kvServer = { "/path": [first answer, second ...] } (the last one repeats)
      const all = JSON.parse(localStorage.kvServer || "{}")[u.pathname];
      if (!all) return json({ ok: true });
      const n = ((window.kvServed ||= {})[u.pathname] = (window.kvServed[u.pathname] || 0) + 1);
      (window.kvAsked ||= []).push([u.pathname, JSON.parse(init.body || "{}")]);
      const a = all[Math.min(n, all.length) - 1];
      if (a.down) throw new TypeError("Failed to fetch");
      return json(a);
    }
    if (u.hostname === "127.0.0.1" || u.protocol === "data:") return real(input, init);
    window.kvRefused.push(u.hostname);
    throw new TypeError(`Test stopped: a call to ${u.hostname} is not allowed`);
  };
  window.alert = (m) => void window.kvAlerts.push(String(m));
  window.confirm = (m) => (window.kvAlerts.push(String(m)), true);
  window.open = (u) => {
    window.kvOpened.push(String(u || ""));
    return { document: { write: (h) => window.kvOpened.push(h), close() {} }, focus() {}, print() {}, close() {} };
  };
};

const pages = new Set();
export const closeAll = () => Promise.all([...pages].map((p) => p.close()));
afterEach(closeAll); // pages left open would fill the computer's memory

/**
 * open("/checkout", { user, admin, storage: { kadai_cart: {...} }, lang: "ta" })
 * user = the customer / shop login, admin = the Super Admin login.
 */
export async function open(path, { user, admin, storage = {}, lang = "en", width = 1200 } = {}) {
  // each page gets its own empty storage, like a new phone
  const ws = new WebSocket(CDP);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  let n = 0;
  const wait = new Map();
  const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    const w = wait.get(m.id);
    if (!w) return;
    wait.delete(m.id);
    if (m.error) w.no(new Error(m.error.message));
    else w.ok(m.result);
  };
  let sessionId;
  const send = (method, params = {}) => new Promise((ok, no) => {
    wait.set(++n, { ok, no });
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId, width, height: 1600 });
  sessionId = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
  const login = (u) => JSON.stringify({ ...(typeof u === "string" ? { uid: u } : u), idToken: tokenOf(typeof u === "string" ? { uid: u } : u), refreshToken: tokenOf(typeof u === "string" ? { uid: u } : u), expiresAt: Date.now() + 3600_000 });
  const store = { kv_welcome_seen: "1", kv_install_dismissed: String(Date.now()), ...(lang === "ta" ? { kadai_lang: "ta" } : {}), ...(user ? { kadai_user: login(user) } : {}), ...(admin ? { kadai_admin: login(admin) } : {}), ...Object.fromEntries(Object.entries(storage).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])) };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.hostname === "127.0.0.1") { (${inPage})(${JSON.stringify(PROJECT)}, ${JSON.stringify(EMULATOR)}); if (!sessionStorage.kvReady) { sessionStorage.kvReady = 1; for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(k, v); } }` });
  await send("Page.navigate", { url: SITE + path });

  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const text = () => run("document.body ? document.body.innerText : ''");
  const page = {
    run, text, errors,
    /** Waits until this is true in the page (an expression), or until this text shows. */
    async until(what, ms = 20_000) {
      const js = what instanceof RegExp ? `${what}.test(document.body?.innerText || "")` : what;
      for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await run(js).catch(() => false)) return;
      throw new Error(`Waited for ${what} on ${path}. The page shows:\n${(await text()).slice(0, 1500)}\nalerts: ${JSON.stringify(await page.alerts())}\nerrors: ${errors.slice(0, 3).join("\n")}`);
    },
    has: (id) => run(`!!document.getElementById(${JSON.stringify(id)})`),
    async tap(id) {
      await page.until(`!!document.getElementById(${JSON.stringify(id)})`);
      await run(`document.getElementById(${JSON.stringify(id)}).click()`);
      await new Promise((r) => setTimeout(r, 150));
    },
    /** Taps the smallest thing with exactly this text. */
    async tapText(label) {
      const find = `[...document.querySelectorAll("div,a,button,span")].filter((e) => e.innerText?.trim() === ${JSON.stringify(label)}).pop()`;
      await page.until(`!!${find}`);
      await run(`${find}.click()`);
      await new Promise((r) => setTimeout(r, 150));
    },
    async type(selector, value) {
      const el = `document.querySelector(${JSON.stringify(selector)})`;
      await page.until(`!!${el}`);
      await run(`(() => { const e = ${el}; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      await new Promise((r) => setTimeout(r, 100));
    },
    alerts: () => run("window.kvAlerts || []"),
    opened: () => run("window.kvOpened || []"),
    writes: () => run("window.kvCalls || []"),
    /** Saves a picture of the page, to look at. */
    shot: async (file) => writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")),
    go: async (p) => void (await send("Page.navigate", { url: SITE + p })),
    async close() {
      pages.delete(page);
      const s = sessionId;
      sessionId = undefined;
      if (s) await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
      ws.close();
    },
  };
  pages.add(page);
  return page;
}
