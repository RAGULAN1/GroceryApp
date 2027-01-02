// The tests talk ONLY to the Firestore emulator on this computer, never to the live database:
// every call the app makes to firestore.googleapis.com is sent to the emulator, and any other address is refused.
// Each test file uses its own empty project, so the files can run at the same time.
import { Buffer } from "node:buffer";
import { basename } from "node:path";
import AsyncStorage from "./stubs.mjs";

const HOST = process.env.KV_EMULATOR;
if (!/^127\.0\.0\.1:\d+$/.test(HOST || "")) throw new Error("Run these tests with: npm run test:rules");

export const PROJECT = `kv-${basename(process.argv[1], ".test.mjs").replace(/[^a-z0-9]/g, "")}`;
const LIVE = "projects/kadai-veedhi/";
const realFetch = globalThis.fetch;
const toTest = (s) => s.replaceAll(LIVE, `projects/${PROJECT}/`);
const ROOT = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

/** How many calls the app's own code made (the server's free plan has a limit). */
export const calls = { count: 0 };
globalThis.fetch = (url, options = {}) => {
  const u = new URL(String(url));
  calls.count++;
  if (u.hostname !== "firestore.googleapis.com") throw new Error(`Test stopped: a call to ${u.hostname} is not allowed`);
  const body = typeof options.body === "string" ? toTest(options.body) : options.body;
  return realFetch(toTest(`http://${HOST}${u.pathname}${u.search}`), { ...options, body });
};

// ---------- logins ----------
export const OWNER = { uid: "kvowner", email: "kadaiveedhi.admin@gmail.com" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function tokenOf(user) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: user.uid, user_id: user.uid, email: user.email || `${user.uid}@test.local`, iat: now, auth_time: now, exp: now + 3600, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}` };
  return `${b64({ alg: "none", typ: "JWT" })}.${b64(claims)}.`;
}

/** Runs fn with this person logged in (a uid, a { uid, email }, or null = signed out). Uses the app's own login record. */
export async function as(user, fn) {
  const u = typeof user === "string" ? { uid: user } : user;
  if (u) await AsyncStorage.setItem("kadai_user", JSON.stringify({ ...u, idToken: tokenOf(u), refreshToken: "test", expiresAt: Date.now() + 3600_000 }));
  else await AsyncStorage.removeItem("kadai_user");
  try {
    return await fn();
  } finally {
    await AsyncStorage.removeItem("kadai_user");
  }
}

// ---------- plain values <-> Firestore values ----------
const enc = (v) =>
  v === null ? { nullValue: null }
  : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === "object" ? { mapValue: { fields: fieldsOf(v) } }
  : { stringValue: String(v) };
export const fieldsOf = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = (v) =>
  "integerValue" in v ? Number(v.integerValue)
  : "arrayValue" in v ? (v.arrayValue.values || []).map(dec)
  : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]))
  : Object.values(v)[0];

async function call(path, options, auth) {
  const headers = { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) };
  const res = await realFetch(`${ROOT}${path}`, { ...options, headers });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

// ---------- direct database work, past the rules (to prepare and to look) ----------
export async function seed(path, data) {
  const r = await call(`/${path}`, { method: "PATCH", body: JSON.stringify({ fields: fieldsOf(data) }) }, "owner");
  if (r.status !== 200) throw new Error(`seed ${path}: ${JSON.stringify(r.json)}`);
}
export async function peek(path) {
  const r = await call(`/${path}`, {}, "owner");
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Error(`peek ${path}: ${r.status}`);
  return Object.fromEntries(Object.entries(r.json.fields || {}).map(([k, v]) => [k, dec(v)]));
}

// ---------- direct tries as one person, as somebody with technical skill could do ----------
// Each gives the HTTP status: 200 = allowed, 403 = refused by the rules.
const auth = (user) => (user ? tokenOf(typeof user === "string" ? { uid: user } : user) : "");
export const tryRead = async (user, path) => (await call(`/${path}`, {}, auth(user))).status;
/** Changes only these fields. */
export const tryUpdate = async (user, path, data) =>
  (await call(`/${path}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join("&")}`, { method: "PATCH", body: JSON.stringify({ fields: fieldsOf(data) }) }, auth(user))).status;
export const tryCreate = async (user, collection, id, data) =>
  (await call(`/${collection}?documentId=${id}`, { method: "POST", body: JSON.stringify({ fields: fieldsOf(data) }) }, auth(user))).status;
/** Several changes saved together: [{ create | update: path, data }]. */
export const tryCommit = async (user, list) => {
  const name = (p) => `projects/${PROJECT}/databases/(default)/documents/${p}`;
  const writes = list.map((w) => ({ update: { name: name(w.create || w.update), fields: fieldsOf(w.data) }, ...(w.create ? { currentDocument: { exists: false } } : { updateMask: { fieldPaths: Object.keys(w.data) } }) }));
  return (await call(":commit", { method: "POST", body: JSON.stringify({ writes }) }, auth(user))).status;
};
export const tryDelete = async (user, path) => (await call(`/${path}`, { method: "DELETE" }, auth(user))).status;
/** Every shop's records of one kind at once (a "collection group" question). */
export const tryListEverywhere = async (user, collection) =>
  (await call(":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection, allDescendants: true }] } }) }, auth(user))).status;

/** Every record of one collection, past the rules: [{ id, ...fields }]. */
export async function peekAll(collection) {
  const r = await call(`/${collection}?pageSize=300`, {}, "owner");
  return (r.json.documents || []).map((d) => ({ id: d.name.split("/").pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)])) }));
}
