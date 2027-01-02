// Step 0.4 part 2: a backup can really be put back (COMMON_APP_PLAN.md). Only in the test database on this computer.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { PROJECT, calls, peek, seed } from "../setup/emulator.mjs";
import { fileOf, newEnv, night } from "../setup/backup-night.mjs";
import { compare, countsOf, emptyTest, isSame, putBack, recordsOf } from "../setup/restore.mjs";

const HOST = process.env.KV_EMULATOR;
const SUNDAY = Date.parse("2027-01-03T06:00:00Z");
const DOCS = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
// (the test kit refuses every address except the live one, which it turns into the emulator: this way through is for the tool)
const kit = globalThis.fetch;
const plain = (url, o) => kit(String(url).replace(`http://${HOST}`, "https://firestore.googleapis.com"), o);
globalThis.fetch = (url, o) => (String(url).startsWith(`http://${HOST}/`) ? plain(url, o) : kit(url, o));

/** Values of every kind, as Firestore keeps them. */
const KINDS = {
  text: { stringValue: 'தமிழ் "quotes" \\ and\nnew line 😀' }, empty: { stringValue: "" }, whole: { integerValue: "9007199254740993" }, part: { doubleValue: 12.35 },
  yes: { booleanValue: true }, no: { booleanValue: false }, nothing: { nullValue: null }, date: { timestampValue: "2026-12-31T18:30:00.123456Z" },
  list: { arrayValue: { values: [{ stringValue: "a" }, { integerValue: "2" }, { mapValue: { fields: { x: { nullValue: null } } } }] } }, noList: { arrayValue: { values: [] } },
  group: { mapValue: { fields: { deep: { mapValue: { fields: { "odd name.x": { doubleValue: -0.5 } } } } } } }, noGroup: { mapValue: { fields: {} } },
  place: { geoPointValue: { latitude: 11.34, longitude: 77.72 } }, bytes: { bytesValue: "AAEC/w==" }, link: { referenceValue: `projects/${PROJECT}/databases/(default)/documents/users/u1` },
};
const put = async (path, fields) => {
  const r = await plain(`${DOCS}:commit`, { method: "POST", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ writes: [{ update: { name: `projects/${PROJECT}/databases/(default)/documents/${path}`, fields } }] }) });
  assert.equal(r.status, 200, path);
};
async function sample() {
  await put("orders/all-kinds", KINDS);
  await put("orders/no-fields", {});
  await put("users/தமிழ் id", { name: { stringValue: "x" } });
  await put('"products"/odd', { price: { integerValue: "5" } });
  await put("productImages/p1", { data: { stringValue: "x".repeat(900_000) } });
  await seed("shops/s1", { shopName: "A" });
  await seed("shops/s1/creditBook/9", { balance: 250 });
  await seed("shops/only-a-parent/bills/b1", { total: 90.5 }); // the shop itself does not exist
  await Promise.all(Array.from({ length: 650 }, (_, i) => seed(`masters/m${i}`, { name: `m ${i}` })));
}
beforeEach(() => emptyTest(HOST, PROJECT));

test("back up, empty the database, put back: every record is the same", async (t) => {
  await sample();
  const { saved, mark } = await night(t, SUNDAY);
  assert.equal(mark.status, "complete");
  const records = recordsOf(saved);
  assert.equal(records.size, 658);
  for (const [id, n] of Object.entries(mark.counts)) assert.equal(countsOf(records)[id] || 0, n, id);
  await emptyTest(HOST, PROJECT);
  assert.equal(await peek("shops/s1"), null, "the database is empty");
  await putBack(records, HOST, PROJECT);
  const result = await compare(records, mark.collections, HOST, PROJECT);
  assert.ok(isSame(result), JSON.stringify(result));
  assert.equal((await peek("shops/s1/creditBook/9")).balance, 250);
  // looked at directly too, not only with the tool's own compare
  const r = await (await plain(`${DOCS}/orders/all-kinds`, { headers: { Authorization: "Bearer owner" } })).json();
  for (const k of ["text", "whole", "part", "no", "nothing", "date", "list", "group", "bytes", "link"]) assert.deepEqual(r.fields[k], KINDS[k], k);
});

test("compare notices a changed, a missing and an extra record", async (t) => {
  await seed("shops/s1", { a: 1 });
  await seed("shops/s2", { a: 1 });
  const { saved } = await night(t, SUNDAY);
  const records = recordsOf(saved);
  const now = () => compare(records, ["shops"], HOST, PROJECT);
  assert.ok(isSame(await now()));
  await seed("shops/s1", { a: 2 });
  assert.deepEqual((await now()).shops, { file: 2, back: 2, different: 1 });
  await putBack(records, HOST, PROJECT);
  await seed("shops/s3", { a: 1 });
  assert.equal(isSame(await now()), false, "one too many");
  await putBack(new Map([...records].slice(1)), HOST, PROJECT);
  assert.equal(isSame(await now()), false, "one missing");
});

test("a backup made before step 0.4 can be put back", async () => {
  const env = newEnv();
  const row = (path) => ({ document: { name: `projects/kadai-veedhi/databases/(default)/documents/${path}`, fields: { n: { integerValue: "7" }, to: { referenceValue: "projects/kadai-veedhi/databases/(default)/documents/users/u1" } }, createTime: "x" }, readTime: "x" });
  await env.SUBS.put("bkday:2026-12-31", JSON.stringify({ day: "2026-12-31", at: "2026-12-31T16:30:00Z", collections: ["orders", '"products"', "workers"] }));
  await env.SUBS.put("bk:2026-12-31:orders", JSON.stringify([row("orders/o1"), row("orders/o2")]));
  await env.SUBS.put('bk:2026-12-31:"products"', JSON.stringify([row('"products"/p1')]));
  await env.SUBS.put("bk:2026-12-31:workers", '[{"readTime":"x"}]');
  const records = recordsOf(await fileOf(env, "2026-12-31"));
  await putBack(records, HOST, PROJECT);
  assert.ok(isSame(await compare(records, ["orders", '"products"', "workers"], HOST, PROJECT)));
  assert.equal((await peek("orders/o2")).n, 7);
});

test("only the test database on this computer: any other address or project is refused before anything is sent", async () => {
  const records = new Map([["orders/o1", { id: "orders", fields: {} }]]);
  const before = calls.count;
  for (const host of ["firestore.googleapis.com", "127.0.0.1.example.com:80", "localhost:8085", "127.0.0.1:8085@firestore.googleapis.com", "192.168.1.5:8085", "", undefined])
    for (const go of [() => putBack(records, host, PROJECT), () => emptyTest(host, PROJECT), () => compare(records, ["orders"], host, PROJECT)]) await assert.rejects(async () => go(), /Stopped/, String(host));
  for (const project of ["kadai-veedhi", "kv-x/../kadai-veedhi", ""]) await assert.rejects(putBack(records, HOST, project), /Stopped/, project);
  assert.equal(calls.count, before);
});

test("a wrong file is refused: a record twice, or in the wrong collection", () => {
  const d = { document: { name: "projects/p/databases/(default)/documents/orders/o1", fields: {} } };
  assert.throws(() => recordsOf({ orders: [d, d] }), /twice/);
  assert.throws(() => recordsOf({ users: [d] }), /wrong place/);
});
