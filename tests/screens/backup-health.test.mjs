// Step 0.4: Admin shows if the backup is complete, and "Back up now" works in several runs (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeAll, open } from "../setup/browser.mjs";
import { OWNER, seed } from "../setup/emulator.mjs";

const at = (hoursAgo) => new Date(Date.now() - hoursAgo * 3600000).toISOString();
const mark = (hoursAgo, more = {}) => ({ day: at(hoursAgo).slice(0, 10), at: at(hoursAgo), status: "complete", collections: ["orders", "bills"], counts: { orders: 120, bills: 30 }, missing: [], stopped: "", size: 490000, reads: 150, ...more });
const list = (backups, more = {}) => ({ ok: true, backups, phones: 1, reads: 150, readLimit: 20000, readWarn: 15000, storage: 7e6, saves: 30, estimate: 150, ...more });
const admin = (server, more = {}) => open("/admin", { admin: OWNER, storage: { kvServer: server, ...more } });
const openPage = async (p) => {
  await p.until("!!document.getElementById('app-sidebar')");
  if (!(await p.has("menu-server"))) await p.tap("menu-group-g-settings");
  await p.tap("menu-server");
  await p.until("!!document.getElementById('server-panel')");
};
const inner = (p, id) => p.run(`document.getElementById(${JSON.stringify(id)})?.innerText || ""`);
before(() => seed("settings/store", { shopName: "Kadai Veedhi" }));
after(closeAll);

test("complete: green, no red bar, limits shown, right times", async () => {
  const p = await admin({ "/backup-list": [list([mark(2)])] });
  await openPage(p);
  await p.until("!!document.getElementById('backup-status')");
  assert.match(await inner(p, "backup-status"), /Complete/);
  assert.equal(await p.has("backup-bar"), false);
  const t = await p.text();
  assert.match(t, /150 of 20,000/);
  assert.match(t, /11:30 AM/);
  assert.ok(!/9:30 PM: a copy/.test(t));
  assert.equal(await p.has("backup-nophone"), false);
});

test("not complete: red bar on the first page with what is missing; it opens the backup page", async () => {
  const p = await admin({ "/backup-list": [list([mark(1, { status: "partial", missing: ["shops"], stopped: "reads" }), mark(25)], { phones: 0, reads: 19900, storage: 9e8 })] });
  await p.until("!!document.getElementById('backup-bar')");
  assert.match(await inner(p, "backup-bar"), /not complete/);
  assert.match(await inner(p, "backup-bar"), /Missing: Shops/);
  await p.tap("backup-bar");
  await p.until("!!document.getElementById('backup-status')");
  assert.match(await inner(p, "backup-status"), /read limit/);
  assert.match(await inner(p, "backup-nophone"), /Combos & coupons/);
  assert.ok(await p.has("limit-warn-reads"));
  assert.ok(await p.has("limit-warn-storage"));
});

test("the server has stopped: red after 26 hours, from the last answer this phone got", async () => {
  const old = await admin({ "/backup-list": [{ down: true }] }, { kv_backup_seen: [mark(30)] });
  await old.until("!!document.getElementById('backup-bar')");
  assert.match(await inner(old, "backup-bar"), /26 hours/);
});

test("Back up now: asks first, shows the progress, several runs, then complete", async () => {
  const s = (more) => ({ set: "x", day: "2027-01-04", total: 30, left: 30, finished: false, ...more });
  const p = await admin({ "/backup-list": [list([mark(30)]), list([mark(0)])], "/backup-step": [s({ left: 20 }), s({ left: 5 }), s({ left: 0, finished: true, mark: mark(0) })] });
  await openPage(p);
  await p.until("!!document.getElementById('backup-status')");
  await p.tap("job-backup");
  assert.match((await p.alerts()).join(" "), /about 150/);
  await p.until("!!document.getElementById('job-result-backup')");
  assert.match(await inner(p, "job-result-backup"), /Complete/);
  const asked = (await p.run("window.kvAsked")).filter(([path]) => path === "/backup-step").map(([, b]) => b.state?.left ?? null);
  assert.deepEqual(asked, [null, 20, 5]);
});

test("just after Back up now, when the server's list is still old: today's backup is shown", async () => {
  const made = mark(0, { set: "new1" });
  const p = await admin({ "/backup-list": [list([mark(30)])], "/backup-step": [{ finished: true, mark: made }] });
  await openPage(p);
  await p.until("!!document.getElementById('backup-status')");
  await p.tap("job-backup");
  await p.until("/Complete/.test(document.getElementById('backup-status').innerText)");
  assert.ok((await inner(p, "backup-status")).includes(made.day.split("-").reverse().join("-")));
  await p.tap("menu-dashboard");
  assert.equal(await p.has("backup-bar"), false);
});
