// Stock and orders / bills change together, in one save (COMMON_APP_PLAN.md step S1).
//   order.stockTaken = JSON [{ path, qty, name }] - what was really taken off when the order was accepted ("[]" = nothing counted)
//   order.stockBack  = true - it was put back after a cancel, once
// Only products whose stock is counted are touched; a removed or uncounted product is skipped.
// Partner shop: shops/<id>/products/<id>.stockQty · Kadai Veedhi's own products: adminProducts/<id>.stock
import { linesOf } from "./comboLines";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const fieldOf = (path) => (path.startsWith("adminProducts/") ? "stock" : "stockQty");
const round = (v) => Math.round(Number(v) * 1000) / 1000;
const post = (what, body) => authFetch(`${BASE_URL}:${what}?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const takenOf = (order) => {
  try {
    return JSON.parse(order?.stockTaken || "[]") || [];
  } catch {
    return [];
  }
};
/** Cancelled, but the stock was not put back (e.g. cancelled on an older page, or by staff who may not change it). */
export const needsStockBack = (order) => order.status === "Cancelled" && !order.stockBack && takenOf(order).length > 0;

/** [{ path, qty, name }] -> one row for each product that exists and is counted now. */
export async function countedOnly(list) {
  const by = new Map();
  for (const x of list) if (Number(x.qty) > 0) by.set(x.path, { ...x, qty: round((by.get(x.path)?.qty || 0) + Number(x.qty)) });
  if (!by.size) return [];
  const res = await post("batchGet", { documents: [...by.keys()].map((p) => `${DOC_ROOT}/${p}`), mask: { fieldPaths: ["stock", "stockQty"] } });
  if (!res.ok) throw new Error(`Could not read the stock (${res.status})`);
  const ok = new Set();
  for (const r of await res.json()) {
    const path = r.found?.name.split("/documents/")[1];
    const f = path && r.found.fields?.[fieldOf(path)];
    if (f && (f.integerValue !== undefined || f.doubleValue !== undefined)) ok.add(path);
  }
  return [...by.values()].filter((x) => ok.has(x.path));
}

/** sign -1 = sold, +1 = put back. */
export const stockWrites = (list, sign) =>
  list.map((x) => ({
    transform: { document: `${DOC_ROOT}/${x.path}`, fieldTransforms: [{ fieldPath: fieldOf(x.path), increment: Number.isInteger(x.qty) ? { integerValue: String(sign * x.qty) } : { doubleValue: sign * x.qty } }] },
    currentDocument: { exists: true },
  }));

/** Saves everything build() gives, or nothing. Tries again when a product was removed or changed meanwhile. */
export async function saveTogether(build, msg) {
  for (let i = 0; ; i++) {
    const res = await post("commit", { writes: await build() });
    if (res.ok) return;
    if (![400, 404, 409].includes(res.status) || i >= 2) throw Object.assign(new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`), { status: res.status });
  }
}

const orderWrite = (path, fields, updateTime) => ({
  update: { name: `${DOC_ROOT}/${String(path).split("/documents/").pop()}`, fields },
  updateMask: { fieldPaths: Object.keys(fields) },
  currentDocument: updateTime ? { updateTime } : { exists: true },
});
const s = (v) => ({ stringValue: String(v) });
const timeOf = (version) => (typeof version === "function" ? version() : version);
/** The order as it is now; an error when `ok` says it is too late for this change. */
const freshTime = (path, ok) => async () => {
  const res = await authFetch(`${BASE_URL}/${String(path).split("/documents/").pop()}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw new Error(`Could not read the order (${res.status})`);
  const d = await res.json();
  if (!ok(d.fields || {})) throw Object.assign(new Error("This order was changed on another phone."), { status: 403 });
  return d.updateTime;
};

/**
 * Saves the order's new fields and takes `list` off the stock. Returns what was taken.
 * version = the order's updateTime (or a function that reads it): the save fails when someone changed the order
 * meanwhile. Needed, or two phones could take the stock twice - the rules see no change in the second save.
 */
export async function takeStock(orderPath, fields, list, version) {
  let taken = [];
  await saveTogether(async () => {
    taken = await countedOnly(list);
    return [orderWrite(orderPath, { ...fields, stockTaken: s(JSON.stringify(taken)) }, await timeOf(version)), ...stockWrites(taken, -1)];
  }, "Could not update the order");
  return taken;
}
/** Saves the order's new fields and puts `taken` back. */
export const giveStockBack = (orderPath, fields, taken, version) =>
  saveTogether(async () => [orderWrite(orderPath, { ...fields, stockBack: { booleanValue: true } }, await timeOf(version)), ...stockWrites(await countedOnly(taken), 1)], "Could not update the order");

// ---------- a partner shop's own order ----------
const now = () => ({ sellerUpdatedAt: s(new Date().toISOString()) });
/** Accept: status + stock, once (firestore.rules: only from "Placed"). Returns the order's new fields. */
export async function acceptShopOrder(shopId, order) {
  const list = linesOf(order.items).map((i) => ({ path: `shops/${shopId}/products/${i.listingId}`, qty: i.qty, name: i.name }));
  const taken = await takeStock(order.path, { status: s("Processing"), ...now() }, list, freshTime(order.path, (f) => f.status?.stringValue === "Placed"));
  return { status: "Processing", stockTaken: JSON.stringify(taken) };
}
/** Cancel (or, when it is already cancelled, only put the stock back). Returns the order's new fields. */
export async function cancelShopOrder(order) {
  const taken = takenOf(order);
  const fields = { status: s("Cancelled"), ...now() };
  if (taken.length && !order.stockBack) {
    await giveStockBack(order.path, fields, taken, freshTime(order.path, (f) => !f.stockBack?.booleanValue && f.stockTaken?.stringValue === order.stockTaken));
    return { status: "Cancelled", stockBack: true };
  }
  // (not when it was accepted on another phone meanwhile: then its stock has to come back too)
  const fresh = freshTime(order.path, (f) => (f.stockTaken?.stringValue || "") === (order.stockTaken || ""));
  await saveTogether(async () => [orderWrite(order.path, fields, await fresh())], "Could not update the order");
  return { status: "Cancelled" };
}
