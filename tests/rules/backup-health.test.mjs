// Step 0.4: backups in small runs, and a warning when one is not complete (COMMON_APP_PLAN.md).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { backupHealth } from "../../lib/backupHealth.js";
import worker from "../../push-worker/src/index.js";
import { READ_LIMIT, backupList, backupStep, checkBackup, resetDay } from "../../push-worker/src/backup.js";
import { seed } from "../setup/emulator.mjs";
import { fileOf, markOf, newEnv, night, watch } from "../setup/backup-night.mjs";

const DAY = 86400000;
const MONDAY = Date.parse("2027-01-04T06:00:00Z"); // 11:30 AM in India
const refuse = (status) => new Response(`{"error":{"status":"${status === 429 ? "RESOURCE_EXHAUSTED" : "UNAVAILABLE"}"}}`, { status });
/** A made-up page of n records, as Firestore answers. */
const page = (id, from, n, text = "x") => new Response(JSON.stringify(Array.from({ length: n || 1 }, (_, i) => (n ? { document: { name: `projects/p/databases/(default)/documents/${id}/r${String(from + i).padStart(6, "0")}`, fields: { t: { stringValue: text } } }, readTime: "x" } : { readTime: "x" })), null, 2));
/** Answers questions about one collection with this many made-up records. */
const big = (id, count, text) => (asked, q) => {
  if (asked !== id) return null;
  const at = q.startAt ? Number(q.startAt.values[0].referenceValue.split("/r").pop()) + 1 : 0;
  return page(id, at, Math.max(0, Math.min(q.limit, count - at)), text);
};
const names = (saved, id) => saved[id].filter((r) => r.document).map((r) => r.document.name);

before(() => Promise.all([seed("orders/o1", { total: 10 }), seed("shops/s1", { shopName: "A" }), ...Array.from({ length: 700 }, (_, i) => seed(`masters/m${i}`, { name: `தமிழ் ${i}` }))]));

test("more records than one page, from the real database: all are saved, none twice", async (t) => {
  const { saved, mark } = await night(t, MONDAY);
  assert.equal(mark.status, "complete");
  assert.equal(names(saved, "masters").length, 700);
  assert.equal(new Set(names(saved, "masters")).size, 700);
  assert.equal(mark.counts.masters, 700);
  assert.equal(saved.masters.find((r) => r.document.name.endsWith("/m699")).document.fields.name.stringValue, "தமிழ் 699");
});

test("2,500 records, and a collection that ends exactly on a full page", async (t) => {
  for (const n of [2500, 600]) {
    const { saved, mark } = await night(t, MONDAY, { answer: big("bills", n) });
    assert.equal(mark.status, "complete");
    assert.equal(new Set(names(saved, "bills")).size, n);
    assert.equal(names(saved, "bills").length, n);
  }
});

test("a page that is too large is saved in smaller parts", async (t) => {
  const { saved, mark } = await night(t, MONDAY, { env: newEnv({ BACKUP_PART_BYTES: 100_000 }), answer: big("bills", 500, "க".repeat(300)) });
  assert.equal(mark.status, "complete");
  assert.equal(new Set(names(saved, "bills")).size, 500);
});

test("one request fails once: the next run saves it, no warning", async (t) => {
  let n = 0;
  const { mark, sent, saved } = await night(t, MONDAY, { answer: (id) => (id === "shops" && !n++ ? refuse(503) : null) });
  assert.equal(mark.status, "complete");
  assert.equal(names(saved, "shops").length, 1);
  assert.deepEqual(sent, []);
});

test("one collection fails every time: the others are saved, the missing one is named, one message", async (t) => {
  const { env, day, mark, sent, send, saved } = await night(t, MONDAY, { answer: (id) => (id === "shops" ? refuse(503) : null) });
  assert.equal(mark.status, "partial");
  assert.deepEqual(mark.missing, ["shops"]);
  assert.equal(names(saved, "orders").length, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "s:admin:");
  assert.match(sent[0].title + sent[0].body, /[஀-௿]/);
  assert.match(sent[0].body, /[Ss]hops/);
  t.mock.timers.setTime(Date.parse(`${day}T07:30:00Z`)); // 1 PM
  await checkBackup(env, send);
  assert.equal(sent.length, 1, "not told twice");
});

test("no run at all: told at 1 PM, once; nothing is said after a good backup", async (t) => {
  const none = await night(t, MONDAY, { runsWanted: 0 });
  for (const at of ["07:00", "07:30", "08:00"]) {
    t.mock.timers.setTime(Date.parse(`${none.day}T${at}:00Z`));
    await checkBackup(none.env, none.send);
    assert.equal(none.sent.length, at === "07:00" ? 0 : 1, at);
  }
  const good = await night(t, MONDAY);
  t.mock.timers.setTime(Date.parse(`${good.day}T07:30:00Z`));
  await checkBackup(good.env, good.send);
  assert.deepEqual(good.sent, []);
});

test("the 1 PM check also works when the Google login of the server is broken", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-04T07:30:00Z") });
  const env = newEnv();
  await assert.rejects(worker.scheduled({ cron: "0,30 0-16 * * *" }, env)); // no service account key
  assert.ok(env.SUBS.m.has("bktold:2027-01-04"), "the check ran first");
});

test("Back up now: several runs, also while the timer runs; both files are whole", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: MONDAY });
  const env = newEnv();
  let s = null;
  let steps = 0;
  const answer = big("bills", 2500);
  const day = "2027-01-04";
  do {
    const r = await watch(() => backupStep(env, "owner", s), answer);
    assert.ok(r.requests <= 25);
    s = JSON.parse(JSON.stringify(r.result)); // it travels to the page and back
    if (steps++ === 0) {
      const timer = await night(t, MONDAY, { env, answer, runsWanted: 2 });
      assert.equal(timer.mark.status, "complete");
    }
  } while (!s.finished && steps < 20);
  assert.ok(steps > 1);
  assert.equal((await markOf(env, day)).set, s.set);
  assert.equal(new Set(names(await fileOf(env, day), "bills")).size, 2500);
  assert.equal(new Set([...env.SUBS.m.keys()].filter((k) => k.startsWith("bkp:")).map((k) => k.split(":")[2])).size, 1, "the replaced copy is removed");
});

test("Back up now early in the morning: the timer still makes the day's backup", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-04T01:00:00Z") }); // 6:30 AM
  const env = newEnv();
  let s = null;
  do s = await backupStep(env, "owner", s);
  while (!s.finished);
  const { runs, mark, saved } = await night(t, MONDAY, { env });
  assert.ok(runs.length > 0);
  assert.notEqual(mark.set, s.set);
  assert.equal(mark.status, "complete");
  assert.equal(names(saved, "masters").length, 700);
});

test("a collection with quote marks in its name (the live database has one) is saved and downloaded", async (t) => {
  const odd = '"products"';
  const at = (n) => `projects/p/databases/(default)/documents/${odd}/r${String(n).padStart(6, "0")}`;
  const starts = [];
  const answer = (id, q) => {
    if (!id) return new Response(JSON.stringify({ collectionIds: [odd, "orders", "odd:name", ...Array.from({ length: 10 }, (_, i) => `more${i}`)] }));
    if (id !== odd) return null;
    const from = q.startAt ? Number(q.startAt.values[0].referenceValue.split("/r").pop()) + 1 : 0;
    if (q.startAt) starts.push(q.startAt.values[0].referenceValue);
    return new Response(JSON.stringify(Array.from({ length: Math.min(q.limit, 700 - from) }, (_, i) => ({ document: { name: at(from + i), fields: {} } }))));
  };
  const { mark, saved, runs } = await night(t, MONDAY, { answer });
  assert.ok(runs.length > 1, "it must continue in a second run");
  assert.equal(mark.status, "complete");
  assert.equal(new Set(names(saved, odd)).size, 700);
  assert.deepEqual(starts, [at(299), at(599)]);
  assert.deepEqual(saved["odd:name"], []);
  // the same by hand
  const env = newEnv();
  let s = null;
  do s = JSON.parse(JSON.stringify((await watch(() => backupStep(env, "owner", s), answer)).result));
  while (!s.finished);
  assert.equal(s.mark.status, "complete");
  // and a backup from before step 0.4 can be read too
  const old = newEnv();
  await old.SUBS.put("bkday:2026-12-31", JSON.stringify({ day: "2026-12-31", at: "2026-12-31T16:30:00Z", collections: [odd] }));
  await old.SUBS.put(`bk:2026-12-31:${odd}`, '[{"document":{"name":"a"}}]');
  assert.equal((await fileOf(old, "2026-12-31"))[odd].length, 1);
});

test("20,000 reads: it stops before, keeps what it saved, names what is missing, one message", async (t) => {
  const { mark, sent, saved, env } = await night(t, MONDAY, { answer: big("masters", 30000) });
  assert.equal(mark.status, "partial");
  assert.equal(mark.stopped, "reads");
  assert.ok(mark.reads <= READ_LIMIT && mark.reads > READ_LIMIT - 1000, String(mark.reads));
  assert.equal(names(saved, "orders").length, 1, "the important data was saved first");
  assert.ok(mark.missing.includes("masters"));
  assert.equal(sent.length, 1);
  // another backup before the reset shares the same 20,000
  const again = await watch(() => backupStep(env, "owner", null), big("masters", 30000));
  assert.equal(again.result.stopped, "reads");
  assert.ok(again.requests < 3, String(again.requests));
  // after the reset the count starts again
  t.mock.timers.setTime(Date.parse("2027-01-04T08:30:00Z"));
  assert.equal((await backupStep(env, "owner", null)).stopped, "");
});

test("Firestore says its limit is reached: no more requests before the reset", async (t) => {
  const env = newEnv();
  const { runs, mark } = await night(t, MONDAY, { env, answer: (id) => (id === "bills" ? refuse(429) : null) });
  assert.equal(runs.length, 1);
  assert.equal(runs[0].ids.at(-1), "bills");
  assert.deepEqual([mark.status, mark.stopped], ["partial", "limit"]);
  assert.equal((await watch(() => backupStep(env, "owner", null))).requests, 0);
  t.mock.timers.setTime(Date.parse("2027-01-04T08:30:00Z"));
  assert.ok((await watch(() => backupStep(env, "owner", null))).requests > 0);
});

test("the reset is 1:30 PM in India in winter and 12:30 PM in summer, after the last run", () => {
  const at = (iso) => resetDay(new Date(iso));
  assert.notEqual(at("2027-01-04T07:59:00Z"), at("2027-01-04T08:00:00Z"));
  assert.notEqual(at("2027-07-05T06:59:00Z"), at("2027-07-05T07:00:00Z"));
  for (const d of ["2027-01-04", "2027-07-05"]) assert.equal(at(`${d}T06:00:00Z`), at(`${d}T06:59:00Z`), "all six runs are before it");
});

test("kept: 14 days, photos 2 copies, and the last complete backup however old it is", async (t) => {
  const env = newEnv();
  for (let i = 0; i < 17; i++) await night(t, MONDAY + i * DAY, { env, answer: i ? null : big("images", 30) });
  const days = [...env.SUBS.m.keys()].filter((k) => k.startsWith("bkday:"));
  assert.equal(days.length, 14);
  assert.equal(new Set([...env.SUBS.m.keys()].filter((k) => k.startsWith("bkp:")).map((k) => k.split(":")[1])).size, 14);

  const env2 = newEnv();
  const first = await night(t, MONDAY, { env: env2 });
  for (let i = 1; i < 17; i++) await night(t, MONDAY + i * DAY, { env: env2, answer: (id) => (id === "shops" ? refuse(503) : null) });
  assert.equal((await markOf(env2, first.day)).status, "complete");
  assert.equal(names(await fileOf(env2, first.day), "shops").length, 1);

  const env3 = newEnv();
  const sunday = Date.parse("2027-01-03T06:00:00Z");
  for (let w = 0; w < 3; w++) await night(t, sunday + w * 7 * DAY, { env: env3, answer: big("images", 30) });
  await night(t, sunday + 15 * DAY, { env: env3 });
  assert.deepEqual([...new Set([...env3.SUBS.m.keys()].filter((k) => /^bkp:.*:images:/.test(k)).map((k) => k.split(":")[1]))].sort(), ["2027-01-10", "2027-01-17"]);
});

test("a failed second try on the same day does not replace that day's complete backup", async (t) => {
  const { env, day } = await night(t, MONDAY);
  t.mock.timers.setTime(Date.parse("2027-01-04T10:00:00Z"));
  let s = null;
  await watch(async () => {
    do s = await backupStep(env, "owner", s);
    while (!s.finished);
  }, (id) => (id === "shops" ? refuse(503) : null));
  assert.equal(s.mark.status, "partial");
  assert.equal((await markOf(env, day)).status, "complete");
  assert.equal(names(await fileOf(env, day), "shops").length, 1);
});

test("backups from before this step: still listed, downloaded, and removed after 14 days", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: MONDAY });
  const env = newEnv();
  await env.SUBS.put("bkday:2027-01-01", JSON.stringify({ day: "2027-01-01", at: "2027-01-01T16:30:00.000Z", collections: ["orders"] }));
  await env.SUBS.put("bk:2027-01-01:orders", `[{"document":{"name":"x/orders/a"}}]`, { metadata: { size: 37 } });
  await env.SUBS.put("s:admin:u:1", "", { metadata: { e: "https://x" } });
  const list = await backupList(env);
  assert.deepEqual([list.backups[0].day, list.backups[0].collections.length, list.phones], ["2027-01-01", 1, 1]);
  assert.ok(list.storage >= 37);
  assert.equal((await fileOf(env, "2027-01-01")).orders[0].document.name, "x/orders/a");
  for (let i = 0; i < 14; i++) await night(t, MONDAY + i * DAY, { env });
  assert.equal([...env.SUBS.m.keys()].some((k) => k.includes("2027-01-01")), false);
});

test("only the Super Admin can see, run or download a backup", async (t) => {
  const env = newEnv({ ADMIN_EMAIL: "kadaiveedhi.admin@gmail.com", ALLOWED_ORIGINS: "https://kadaiveedhistore.com" });
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const ask = async (email, path, body = {}) => {
    globalThis.fetch = async (u) => (/accounts:lookup/.test(String(u)) ? new Response(JSON.stringify(email ? { users: [{ localId: "u", email }] } : {})) : assert.fail(`went on to ${u}`));
    return (await worker.fetch(new Request(`https://x${path}`, { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(body) }), env)).status;
  };
  for (const path of ["/backup-list", "/backup-step", "/backup-file", "/run-job"]) {
    for (const who of ["staff@x.com", "shop@x.com", "buyer@x.com"]) assert.equal(await ask(who, path, { job: "backup" }), 403, `${who} ${path}`);
    assert.equal(await ask("", path), 401, path);
  }
  assert.equal(await ask("kadaiveedhi.admin@gmail.com", "/backup-list"), 200);
});

test("Admin's own check: complete, not complete, and nothing good for over 26 hours", () => {
  const now = Date.parse("2027-01-05T08:00:00Z");
  const b = (day, at, more = {}) => ({ day, at: `${day}T${at}:00.000Z`, status: "complete", missing: [], ...more });
  assert.equal(backupHealth([b("2027-01-05", "06:10")], now).ok, true);
  assert.equal(backupHealth([b("2027-01-04", "06:30")], now).ok, true, "25.5 hours");
  assert.match(backupHealth([b("2027-01-04", "05:30")], now).text, /26 hours/);
  assert.match(backupHealth([], now).text, /No good backup/);
  const part = backupHealth([b("2027-01-05", "06:50", { status: "partial", missing: ["creditBook"] }), b("2027-01-04", "06:30")], now);
  assert.equal(part.ok, false);
  assert.match(part.text, /Missing: Credit books/);
  assert.equal(backupHealth([{ day: "2027-01-04", at: "2027-01-04T16:30:00.000Z", collections: ["orders"] }], now).ok, true, "a backup from before this step");
});
