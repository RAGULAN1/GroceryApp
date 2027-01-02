// Puts a backup file (Admin -> Server & backups -> Download) into the test database on THIS computer and compares every record.
// It cannot write to the live database: only 127.0.0.1 and a test project name (kv-...) are accepted, and no login is used.
// Customers' details are never printed: messages have only collection names and counts.
import { isDeepStrictEqual } from "node:util";

const LIVE = /^projects\/[^/]+\/databases\/\(default\)\/documents\//;

function testRoot(host, project) {
  if (!/^127\.0\.0\.1:\d{1,5}$/.test(String(host))) throw new Error("Stopped: a backup can only be put into the test database on this computer (127.0.0.1).");
  if (!/^kv-[a-z0-9]+$/.test(String(project))) throw new Error("Stopped: only a test project (kv-...) can be used.");
  return { url: `http://${host}/v1/projects/${project}/databases/(default)/documents`, all: `http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, name: `projects/${project}/databases/(default)/documents/` };
}
async function ask(url, body, method = "POST") {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, body: body && JSON.stringify(body) }); // ("owner" = the emulator's own word for "past the rules")
  if (!r.ok) throw new Error(`The test database answered ${r.status}.`); // (its text could have a customer's details)
  return r.json().catch(() => ({}));
}

/** The records in a backup file, old or new kind: Map path -> { id: collection, fields }. */
export function recordsOf(file) {
  const out = new Map();
  for (const [id, rows] of Object.entries(file)) {
    if (!Array.isArray(rows)) continue; // backupDay, backupInfo
    for (const { document: d } of rows) {
      if (!d) continue; // (an empty collection)
      const path = d.name.replace(LIVE, "");
      if (path === d.name || path.split("/").at(-2) !== id) throw new Error(`A record in ${id} has a wrong place.`);
      if (out.has(path)) throw new Error(`A record in ${id} is in the file twice.`);
      out.set(path, { id, fields: d.fields || {} });
    }
  }
  return out;
}
export function countsOf(records) {
  const n = {};
  for (const { id } of records.values()) n[id] = (n[id] || 0) + 1;
  return n;
}

/** Changes links to other records to the test project, and writes empty lists the same way, so that two copies can be compared. */
function tidy(v, root) {
  if (Array.isArray(v)) return v.map((x) => tidy(x, root));
  if (!v || typeof v !== "object") return v;
  if (typeof v.referenceValue === "string" && Object.keys(v).length === 1) return { referenceValue: v.referenceValue.replace(LIVE, root.name) };
  if (v.arrayValue && Object.keys(v).length === 1) return { arrayValue: { values: tidy(v.arrayValue.values || [], root) } };
  if (v.mapValue && Object.keys(v).length === 1) return { mapValue: { fields: tidyFields(v.mapValue.fields, root) } };
  return v;
}
const tidyFields = (fields, root) => Object.fromEntries(Object.entries(fields || {}).map(([k, x]) => [k, tidy(x, root)]));

export const emptyTest = (host, project) => ask(testRoot(host, project).all, null, "DELETE");

/** Empties the test database and puts the records in. */
export async function putBack(records, host, project) {
  const root = testRoot(host, project);
  await ask(root.all, null, "DELETE");
  let writes = [];
  let size = 0;
  const send = async () => {
    if (writes.length) await ask(`${root.url}:commit`, { writes });
    writes = [];
    size = 0;
  };
  for (const [path, r] of records) {
    const w = { update: { name: root.name + path, fields: tidyFields(r.fields, root) } };
    const n = JSON.stringify(w).length;
    if (writes.length >= 300 || size + n > 4e6) await send();
    writes.push(w);
    size += n;
  }
  await send();
}

/** Compares the test database with the records. Gives { collection: { file, back, different } }. */
export async function compare(records, ids, host, project) {
  const root = testRoot(host, project);
  const out = {};
  for (const id of ids) {
    const rows = await ask(`${root.url}:runQuery`, { structuredQuery: { from: [{ collectionId: id, allDescendants: true }] } });
    const back = new Map(rows.filter((r) => r.document).map((r) => [r.document.name.replace(root.name, ""), r.document.fields || {}]));
    const wanted = [...records].filter(([, r]) => r.id === id);
    const different = wanted.filter(([path, r]) => !back.has(path) || !isDeepStrictEqual(tidyFields(back.get(path), root), tidyFields(r.fields, root))).length;
    out[id] = { file: wanted.length, back: back.size, different };
  }
  return out;
}
export const isSame = (result) => Object.values(result).every((r) => r.file === r.back && !r.different);
