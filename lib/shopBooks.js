// A shop's own money books (private to the shop and the Super Admin - firestore.rules):
//   shops/<id>/expenses/<id>            { kind, amount, note, day "YYYY-MM-DD", active, createdAt, by }
//   shops/<id>/stockIns/<id>            { listingId, name, unit, qty, buyRate, total, createdAt, by }   (Add stock)
//   shops/<id>/creditBook/<mobile>      { name, phone, balance, active, updatedAt, lastEntryId, limit }  (Credit book)
//   shops/<id>/creditEntries/<id>      { phone, type: "credit" | "payment" | "void", amount, billId, mode, note, at, by }
//   shops/<id>/stockOuts/<id>           { listingId, name, unit, qty, reason, rate, total, supplierId, supplierName, note, day, at, by } (Stock out)
//   shops/<id>/purchaseOrders/<id>      { supplierId, supplierName, supplierPhone, items (JSON [{ listingId, name, unit, qty, rate }]), count, status "open" | "received" | "cancelled", day, at, by, receivedAt, received (JSON), receivedBy } (Order from supplier)
// Remove = hide (active false); entries are never changed. Only the Super Admin deletes for good.
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const s = (v) => ({ stringValue: String(v ?? "") });
const n = (v) => ({ doubleValue: Math.round((Number(v) || 0) * 100) / 100 });
const val = (x) => (x ? (x.stringValue ?? x.doubleValue ?? (x.integerValue !== undefined ? Number(x.integerValue) : undefined) ?? x.booleanValue ?? "") : "");
const plain = (doc) => {
  const out = { id: String(doc.name || "").split("/").pop() };
  for (const [k, v] of Object.entries(doc.fields || {})) out[k] = val(v);
  return out;
};
const errorOf = async (res, msg) => new Error((await res.json().catch(() => ({})))?.error?.message || `${msg} (${res.status})`);
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const money = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

async function query(path, coll, where, orderField) {
  const res = await authFetch(`${BASE_URL}/${path}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: coll }],
        ...(where ? { where } : {}),
        ...(orderField ? { orderBy: [{ field: { fieldPath: orderField }, direction: "DESCENDING" }] } : {}),
        limit: 2000,
      },
    }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load");
  return (await res.json()).filter((r) => r.document).map((r) => plain(r.document));
}
const range = (field, from, to) => {
  const f = [{ fieldFilter: { field: { fieldPath: field }, op: "GREATER_THAN_OR_EQUAL", value: s(from) } }];
  if (to) f.push({ fieldFilter: { field: { fieldPath: field }, op: "LESS_THAN", value: s(to) } });
  return f.length > 1 ? { compositeFilter: { op: "AND", filters: f } } : f[0];
};

// ---------- expenses ----------
export const EXPENSE_KINDS = [
  ["rent", "🏠 Shop rent"],
  ["eb", "💡 EB (electricity)"],
  ["salary", "👥 Salary"],
  ["other", "📝 Other"],
];
export const expenseLabel = (k) => EXPENSE_KINDS.find(([x]) => x === k)?.[1] || k;

/** Expenses with day from..to ("YYYY-MM-DD", to not included), newest first (removed ones too - active false). */
export const loadExpenses = (shopId, fromDay, toDay) => query(`shops/${shopId}`, "expenses", range("day", fromDay, toDay), "day");

export async function saveExpense(shopId, e, by = "") {
  const amount = money(e.amount);
  if (!EXPENSE_KINDS.some(([k]) => k === e.kind)) throw new Error("Choose what the expense is for.");
  if (!(amount > 0)) throw new Error("Type the amount.");
  if (amount > 10000000) throw new Error("The amount is too big.");
  if (e.kind === "other" && !String(e.note || "").trim()) throw new Error("Type what the other expense is for.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.day || "")) throw new Error("Choose the date.");
  const id = e.id || newId();
  const fields = { kind: s(e.kind), amount: n(amount), note: s(String(e.note || "").trim().slice(0, 120)), day: s(e.day), active: { booleanValue: true }, createdAt: s(e.createdAt || new Date().toISOString()), by: s(by) };
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/expenses/${id}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save the expense");
  return plain(await res.json());
}

/** Remove (hide) / restore an expense. */
export async function setExpenseActive(shopId, id, active) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/expenses/${id}?updateMask.fieldPaths=active&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { active: { booleanValue: !!active } } }),
  });
  if (!res.ok) throw await errorOf(res, "Could not change the expense");
}

// ---------- stock bought (Add stock) ----------
/** Saves one stock-in with its buy rate (per item / per kg). */
export async function recordStockIn(shopId, { listingId, name, unit, qty, buyRate }, by = "") {
  const q = Math.round((Number(qty) || 0) * 1000) / 1000;
  const rate = money(buyRate);
  const fields = { listingId: s(listingId), name: s(name), unit: s(unit), qty: n(q), buyRate: n(rate), total: n(q * rate), createdAt: s(new Date().toISOString()), by: s(by) };
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/stockIns/${newId()}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save the buy rate");
  return plain(await res.json());
}

export const loadStockIns = (shopId, fromIso, toIso) => query(`shops/${shopId}`, "stockIns", range("createdAt", fromIso, toIso), "createdAt");

/** { listingId: latest buy rate } from stock-ins (newest first list). */
export function latestRates(stockIns) {
  const out = {};
  for (const x of stockIns) if (x.listingId && Number(x.buyRate) > 0 && out[x.listingId] === undefined) out[x.listingId] = Number(x.buyRate);
  return out;
}

// ---------- credit book ----------
export const cleanMobile = (v) => {
  const m = String(v || "").replace(/\D/g, "").slice(-10);
  return /^[6-9]\d{9}$/.test(m) ? m : "";
};

/** Every customer with a credit book, most owed first. */
export async function loadCreditBook(shopId) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/creditBook?pageSize=1000&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load the credit book");
  return ((await res.json()).documents || []).map(plain).map((c) => ({ ...c, balance: Number(c.balance) || 0 })).sort((a, b) => b.balance - a.balance || String(a.name).localeCompare(String(b.name)));
}

/** One customer's entries, newest first. */
export async function loadCreditEntries(shopId, phone) {
  const where = { fieldFilter: { field: { fieldPath: "phone" }, op: "EQUAL", value: s(phone) } };
  return (await query(`shops/${shopId}`, "creditEntries", where)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Every customer's entries from..to (ISO), for the month's report. */
export const loadCreditMonth = (shopId, fromIso, toIso) => query(`shops/${shopId}`, "creditEntries", range("at", fromIso, toIso), "at");

const no = (text) => Object.assign(new Error(text), { text });

/**
 * One credit-book change as commit writes: the entry + the customer's balance, always together (step D1).
 * The entry's ID comes from the bill / order, so nothing is added twice:
 *   b_<bill> credit bill · v_<bill> that bill cancelled · o_<order> rest of a Tick & Pick order · m_<random> payment / old balance.
 * admin = the shop owner (or Super Admin): only they open a book, record payments and cancel credit bills (firestore.rules).
 */
export async function creditWrites(shopId, { id, phone, name, type, amount, billId = "", mode = "", note = "", admin = true }, by = "") {
  const m = cleanMobile(phone);
  if (!m) throw no("Type the customer's 10-digit mobile number.");
  const a = money(amount);
  if (!(a > 0)) throw no("Type the amount.");
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/creditBook/${m}?key=${FIREBASE_API_KEY}`);
  if (!res.ok && res.status !== 404) throw await errorOf(res, "Could not load the credit book");
  const book = res.ok ? plain(await res.json()) : null;
  if (!book && !admin) throw no("This customer has no credit book. Only the shop owner can open one.");
  if (!book && type !== "credit") throw no("This customer has no credit book.");
  if (type === "credit" && book?.active === false) throw no("This customer's credit book is closed.");
  if (type === "credit" && !admin && typeof book.limit === "number" && money(Number(book.balance) + a) > book.limit) throw no("This bill goes over the customer's credit limit. Ask the shop owner.");
  const now = new Date().toISOString();
  const head = { phone: s(m), updatedAt: s(now), lastEntryId: s(id), ...(book ? {} : { active: { booleanValue: true } }) };
  const called = String(name || "").trim().slice(0, 60);
  if (admin && (called || !book)) head.name = s(called);
  return [
    { update: { name: `${DOC_ROOT}/shops/${shopId}/creditBook/${m}`, fields: head }, updateMask: { fieldPaths: Object.keys(head) }, updateTransforms: [{ fieldPath: "balance", increment: { doubleValue: type === "credit" ? a : -a } }], currentDocument: { exists: !!book } },
    { update: { name: `${DOC_ROOT}/shops/${shopId}/creditEntries/${id}`, fields: { phone: s(m), type: s(type), amount: n(a), billId: s(billId), mode: s(mode), note: s(String(note).trim().slice(0, 120)), at: s(now), by: s(by) } }, currentDocument: { exists: false } },
  ];
}

async function commit(writes, msg) {
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ writes }) });
  if (!res.ok) throw await errorOf(res, msg);
}
const save = async (shopId, entry, by) => commit(await creditWrites(shopId, entry, by), "Could not save in the credit book");

/** Shop owner: a balance from before, or credit given by hand (opens the book for a new customer). */
export const addOldBalance = (shopId, { phone, name, amount, note }, by) => save(shopId, { id: `m_${newId()}`, phone, name, type: "credit", amount, note }, by);
/** Shop owner: the customer paid. */
export const addPayment = (shopId, { phone, amount, mode, note }, by) => save(shopId, { id: `m_${newId()}`, phone, type: "payment", amount, mode, note }, by);

/** Is this credit bill in the customer's book? (Older bills: the entry has a random ID.) */
export const billInBook = async (shopId, bill) => (await loadCreditEntries(shopId, cleanMobile(bill.customerPhone))).some((e) => e.type === "credit" && e.billId === bill.id);

/** Does this customer have a credit book in the shop? { balance, active } or null. */
export async function creditBookOf(shopId, phone) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/creditBook/${cleanMobile(phone) || "0"}?key=${FIREBASE_API_KEY}`);
  if (res.status === 404) return null;
  if (!res.ok) throw await errorOf(res, "Could not load the credit book");
  return plain(await res.json());
}

/** Shop owner: the unpaid rest of a collected Tick & Pick order goes in the buyer's credit book (step C2b part 2). */
export async function balanceToCredit(shopId, order, by = "") {
  const now = new Date().toISOString();
  const no6 = `#${String(order.id).slice(-6).toUpperCase()}`;
  const book = await creditBookOf(shopId, order.phone);
  const writes = await creditWrites(shopId, { id: `o_${order.id}`, phone: order.phone, name: book ? "" : order.name, type: "credit", amount: Number(order.total) - Number(order.advanceAmount), billId: no6, note: "Tick & Pick" }, by);
  const fields = { balanceStatus: s("credit"), balanceAt: s(now), sellerUpdatedAt: s(now) };
  await commit([...writes, { update: { name: `${DOC_ROOT}/orders/${order.id}`, fields }, updateMask: { fieldPaths: Object.keys(fields) }, currentDocument: { exists: true } }], "Could not save in the credit book");
}

// ---------- supplier dues ----------
//   shops/<id>/supplierDues/<id> { supplierId, supplierName, type: "bill" | "payment", amount, billNo, mode, note, day "YYYY-MM-DD", at, by }
// "bill" = stock bought on credit (the shop owes more); "payment" = the shop paid the supplier. Never changed.
export async function loadSupplierDues(shopId) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/supplierDues?pageSize=1000&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load supplier dues");
  return ((await res.json()).documents || []).map(plain).map((x) => ({ ...x, amount: Number(x.amount) || 0 })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** { supplierId: owed } from the entries ("bill" adds; "payment" and "return" (goods sent back) take off). */
export function duesBySupplier(entries) {
  const out = {};
  for (const e of entries) out[e.supplierId] = Math.round(((out[e.supplierId] || 0) + (e.type === "bill" ? e.amount : -e.amount)) * 100) / 100;
  return out;
}

export async function addSupplierDue(shopId, { supplierId, supplierName, type, amount, billNo = "", mode = "", note = "", day }, by = "") {
  const a = money(amount);
  if (!supplierId) throw new Error("Choose the supplier.");
  if (!["bill", "payment", "return"].includes(type)) throw new Error("Choose bill or payment.");
  if (!(a > 0)) throw new Error("Type the amount.");
  if (a > 10000000) throw new Error("The amount is too big.");
  const fields = {
    supplierId: s(supplierId),
    supplierName: s(String(supplierName || "").slice(0, 60)),
    type: s(type),
    amount: n(a),
    billNo: s(String(billNo).trim().slice(0, 40)),
    mode: s(mode),
    note: s(String(note).trim().slice(0, 120)),
    day: s(day || ymd()),
    at: s(new Date().toISOString()),
    by: s(by),
  };
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/supplierDues/${newId()}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return plain(await res.json());
}

// ---------- stock out (damaged / expired / lost / return to supplier) ----------
// Takes the items off the stock count and saves why, all at once. A return to a supplier also takes
// its value off what the shop owes that supplier (a supplierDues "return" entry). Never changed.
export const STOCK_OUT_REASONS = [
  ["damaged", "💥 Damaged"],
  ["expired", "⏳ Expired"],
  ["lost", "❓ Lost / missing"],
  ["return", "↩️ Return to supplier"],
];
export const stockOutLabel = (r) => STOCK_OUT_REASONS.find(([x]) => x === r)?.[1] || r;

export const loadStockOuts = (shopId, fromIso, toIso) => query(`shops/${shopId}`, "stockOuts", range("at", fromIso, toIso), "at");

/** Returns the new stock count (or NaN when the stock was not counted before). */
export async function recordStockOut(shopId, { listingId, name, unit, qty, reason, rate, supplierId = "", supplierName = "", note = "", counted = true }, by = "") {
  const q = Math.round((Number(qty) || 0) * 1000) / 1000;
  const r = money(rate);
  const total = money(q * r);
  if (!listingId) throw new Error("Choose the product.");
  if (!(q > 0)) throw new Error("Type how many.");
  if (q > 100000) throw new Error("The number is too big.");
  if (!STOCK_OUT_REASONS.some(([k]) => k === reason)) throw new Error("Choose why.");
  if (reason === "return" && !supplierId) throw new Error("Choose the supplier.");
  if (total > 10000000) throw new Error("The amount is too big.");
  const day = ymd();
  const at = new Date().toISOString();
  const sup = reason === "return" ? supplierId : "";
  // the stock count goes down only when the product's stock is counted (else it would start below 0)
  const writes = [
    ...(counted ? [{ transform: { document: `${DOC_ROOT}/shops/${shopId}/products/${listingId}`, fieldTransforms: [{ fieldPath: "stockQty", increment: Number.isInteger(q) ? { integerValue: String(-q) } : { doubleValue: -q } }] } }] : []),
    {
      update: {
        name: `${DOC_ROOT}/shops/${shopId}/stockOuts/${newId()}`,
        fields: { listingId: s(listingId), name: s(String(name || "").slice(0, 80)), unit: s(unit), qty: n(q), reason: s(reason), rate: n(r), total: n(total), supplierId: s(sup), supplierName: s(sup ? String(supplierName || "").slice(0, 60) : ""), note: s(String(note).trim().slice(0, 120)), day: s(day), at: s(at), by: s(by) },
      },
      currentDocument: { exists: false },
    },
  ];
  if (sup && total > 0)
    writes.push({
      update: {
        name: `${DOC_ROOT}/shops/${shopId}/supplierDues/${newId()}`,
        fields: { supplierId: s(sup), supplierName: s(String(supplierName || "").slice(0, 60)), type: s("return"), amount: n(total), billNo: s(""), mode: s(""), note: s(`${q} × ${String(name || "").slice(0, 60)}`.slice(0, 120)), day: s(day), at: s(at), by: s(by) },
      },
      currentDocument: { exists: false },
    });
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ writes }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
  if (!counted) return NaN;
  const v = (await res.json()).writeResults?.[0]?.transformResults?.[0];
  return Number(v?.integerValue ?? v?.doubleValue);
}

// ---------- workers + attendance (Settings -> Staff attendance) ----------
//   shops/<id>/workers/<id>       { name, phone, salary (a month), active, createdAt }
//   shops/<id>/attendance/<day>   { day "YYYY-MM-DD", marks: { workerId: "p" | "h" | "a" }, at, by }
// "p" present, "h" half day, "a" absent. Salary paid goes into Expenses (kind "salary").
export async function loadWorkers(shopId) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/workers?pageSize=300&key=${FIREBASE_API_KEY}`);
  if (!res.ok) throw await errorOf(res, "Could not load the staff");
  return ((await res.json()).documents || []).map(plain).map((w) => ({ ...w, salary: Number(w.salary) || 0 })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

export async function saveWorker(shopId, w) {
  const name = String(w.name || "").trim();
  const salary = money(w.salary);
  if (!name) throw new Error("Type the name.");
  if (name.length > 60) throw new Error("The name is too long.");
  if (salary < 0 || salary > 10000000) throw new Error("Check the salary.");
  const phone = String(w.phone || "").replace(/\D/g, "").slice(-10);
  const id = w.id || newId();
  const fields = { name: s(name), phone: s(phone), salary: n(salary), active: { booleanValue: w.active !== false }, createdAt: s(w.createdAt || new Date().toISOString()) };
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/workers/${id}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return { ...plain(await res.json()), salary };
}

/** { day: { workerId: mark } } for days from..to ("YYYY-MM-DD", to not included). */
export async function loadAttendance(shopId, fromDay, toDay) {
  const res = await authFetch(`${BASE_URL}/shops/${shopId}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "attendance" }], where: range("day", fromDay, toDay), limit: 400 } }),
  });
  if (!res.ok) throw await errorOf(res, "Could not load attendance");
  const out = {};
  for (const r of await res.json()) {
    if (!r.document) continue;
    const f = r.document.fields || {};
    const marks = {};
    for (const [k, v] of Object.entries(f.marks?.mapValue?.fields || {})) marks[k] = v.stringValue;
    out[f.day?.stringValue || String(r.document.name).split("/").pop()] = marks;
  }
  return out;
}

export async function saveAttendance(shopId, day, marks, by = "") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Choose the date.");
  const m = {};
  for (const [k, v] of Object.entries(marks || {})) if (["p", "h", "a"].includes(v)) m[k] = s(v);
  const fields = { day: s(day), marks: { mapValue: { fields: m } }, at: s(new Date().toISOString()), by: s(by) };
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/attendance/${day}?key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save attendance");
}

/**
 * One worker's month: present / half / absent / not marked days, and the pay.
 * Pay = salary − absent days × (salary ÷ days in the month); a half day counts half absent. Days not marked count as present.
 */
export function monthPay(worker, att, fromDay, toDay) {
  let p = 0, h = 0, a = 0, none = 0;
  const d = new Date(`${fromDay}T00:00:00`);
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const today = ymd();
  for (let i = 1; i <= days; i++) {
    const day = `${fromDay.slice(0, 8)}${String(i).padStart(2, "0")}`;
    if (day >= toDay || day > today) break;
    const m = att[day]?.[worker.id];
    if (m === "p") p++;
    else if (m === "h") h++;
    else if (m === "a") a++;
    else none++;
  }
  const perDay = (Number(worker.salary) || 0) / days;
  const pay = Math.max(0, Math.round((Number(worker.salary) || 0) - (a + h / 2) * perDay));
  return { p, h, a, none, days, perDay, pay };
}

// ---------- quick price change ----------
//   shops/<id>/priceLog/<id> { listingId, name, unit, old, new, at, by } - written with the price change, never changed
/** Changes many prices at once ([{ listing, price }]) and keeps the old prices in the price log. */
export async function changePrices(shopId, changes, by = "") {
  const at = new Date().toISOString();
  const writes = [];
  for (const { listing, price } of changes) {
    const p = String(money(price));
    writes.push({ update: { name: `${DOC_ROOT}/shops/${shopId}/products/${listing.id}`, fields: { price: s(p), updatedAt: s(at) } }, updateMask: { fieldPaths: ["price", "updatedAt"] }, currentDocument: { exists: true } });
    writes.push({
      update: { name: `${DOC_ROOT}/shops/${shopId}/priceLog/${newId()}`, fields: { listingId: s(listing.id), name: s(String(listing.name || "").slice(0, 80)), unit: s(listing.unit), old: n(listing.price), new: n(p), at: s(at), by: s(by) } },
      currentDocument: { exists: false },
    });
  }
  for (let i = 0; i < writes.length; i += 400) {
    const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
    if (!res.ok) throw await errorOf(res, "Could not save the prices");
  }
}

export const loadPriceLog = (shopId, fromIso) => query(`shops/${shopId}`, "priceLog", range("at", fromIso), "at");

// ---------- order from supplier (purchase orders) ----------
// The shop makes a list for a supplier and sends it on WhatsApp; it stays "open" till the goods come.
// "Goods came" adds the stock (and the supplier due when bought on credit) and marks it "received".
const jsonOf = (x) => {
  try {
    return JSON.parse(x || "[]") || [];
  } catch {
    return [];
  }
};
const poOf = (d) => ({ ...d, items: jsonOf(d.items), received: jsonOf(d.received) });

/** Orders of the last 60 days (open and closed), newest first. */
export async function loadPurchaseOrders(shopId) {
  const from = new Date(Date.now() - 60 * 86400000).toISOString();
  return (await query(`shops/${shopId}`, "purchaseOrders", range("at", from), "at")).map(poOf);
}

export async function savePurchaseOrder(shopId, { supplierId, supplierName, supplierPhone = "", items }, by = "") {
  if (!supplierId) throw new Error("Choose the supplier.");
  const list = (items || [])
    .filter((x) => Number(x.qty) > 0)
    .slice(0, 200)
    .map((x) => ({ listingId: x.listingId, name: String(x.name || "").slice(0, 80), unit: String(x.unit || "").slice(0, 30), qty: Number(x.qty), rate: money(x.rate) }));
  if (!list.length) throw new Error("Add at least one product.");
  const fields = {
    supplierId: s(supplierId),
    supplierName: s(String(supplierName || "").slice(0, 60)),
    supplierPhone: s(String(supplierPhone || "").slice(0, 15)),
    items: s(JSON.stringify(list)),
    count: { integerValue: String(list.length) },
    status: s("open"),
    day: s(ymd()),
    at: s(new Date().toISOString()),
    by: s(by),
  };
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/purchaseOrders/${newId()}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return poOf(plain(await res.json()));
}

/** Mark an open order "received" (with what came) or "cancelled". */
export async function closePurchaseOrder(shopId, id, status, received = [], by = "") {
  const fields = { status: s(status), receivedAt: s(new Date().toISOString()), received: s(JSON.stringify(received.slice(0, 200))), receivedBy: s(by) };
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/shops/${shopId}/purchaseOrders/${id}?${mask}&currentDocument.exists=true&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await errorOf(res, "Could not save");
  return poOf(plain(await res.json()));
}

/** WhatsApp text of an order (English + Tamil heading). */
export function purchaseOrderText(shopName, items, note = "") {
  return [
    `🧾 Order from ${shopName} / ${shopName} ஆர்டர்`,
    `${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`,
    "",
    ...items.filter((x) => Number(x.qty) > 0).map((x, i) => `${i + 1}. ${x.name}${x.unit ? ` (${x.unit})` : ""} × ${x.qty}`),
    "",
    note ? `${note}\n` : "",
    "Please send these items. Thank you! / இந்தப் பொருட்களை அனுப்பவும். நன்றி!",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
}
