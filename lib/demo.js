// Demo shop (/shop-demo): the real shop screen on sample data, for showing shops how Kadai Veedhi works.
// While the demo is on (this browser tab only - sessionStorage), every call to Firebase is answered
// here in the browser: NOTHING reaches the real database, real logins or the push sender.
// The login saved on this phone (kadai_user) is put back when the demo ends (Exit demo, or a new tab).
const ROOT = "projects/kadai-veedhi/databases/(default)/documents";
const FLAG = "kv_demo";
const DB_KEY = "kv_demo_db";
const BACKUP = "kv_demo_backup";
export const DEMO_UID = "demo-shop";
const DEMO_EMAIL = "demo@kadaiveedhistore.com";

const web = () => typeof window !== "undefined" && typeof sessionStorage !== "undefined" && typeof localStorage !== "undefined";
export const isDemo = () => {
  try {
    return web() && sessionStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
};

// ---------- Firestore values ----------
function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === "object") return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
}
const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toValue(v)]));
function plain(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(plain);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, plain(x)]));
  return undefined;
}
const getField = (fields, path) => {
  let cur = { mapValue: { fields } };
  for (const p of String(path).replace(/`/g, "").split(".")) cur = cur?.mapValue?.fields?.[p];
  return cur;
};

// ---------- sample data ----------
const PRODUCTS = [
  ["Ponni Rice", "பொன்னி அரிசி", "1 kg", 62, 70, 40, "Grains"],
  ["Idli Rice", "இட்லி அரிசி", "1 kg", 48, 55, 4, "Grains"],
  ["Toor Dal", "துவரம் பருப்பு", "1 kg", 150, 165, 18, "Dal & Pulses"],
  ["Urad Dal", "உளுந்து", "1 kg", 135, 150, 3, "Dal & Pulses"],
  ["Moong Dal", "பாசிப் பருப்பு", "500 g", 70, 78, 12, "Dal & Pulses"],
  ["Sunflower Oil", "சூரியகாந்தி எண்ணெய்", "1 L", 145, 160, 22, "Oils"],
  ["Groundnut Oil", "கடலை எண்ணெய்", "1 L", 190, 210, 2, "Oils"],
  ["Gingelly Oil", "நல்லெண்ணெய்", "500 ml", 160, 175, 9, "Oils"],
  ["Sugar", "சர்க்கரை", "1 kg", 46, 50, 35, "Sugar, Salt & Jaggery"],
  ["Salt", "உப்பு", "1 kg", 22, 25, 30, "Sugar, Salt & Jaggery"],
  ["Jaggery", "வெல்லம்", "1 kg", 70, 80, 5, "Sugar, Salt & Jaggery"],
  ["Turmeric Powder", "மஞ்சள் தூள்", "100 g", 30, 35, 25, "Masala & Spices"],
  ["Chilli Powder", "மிளகாய் தூள்", "100 g", 38, 42, 1, "Masala & Spices"],
  ["Sambar Powder", "சாம்பார் பொடி", "100 g", 45, 50, 14, "Masala & Spices"],
  ["Cashew", "முந்திரி", "100 g", 95, 110, 8, "Nuts & Dry Fruits"],
  ["Tea Powder", "டீ தூள்", "250 g", 120, 130, 16, "Beverages"],
  ["Coffee Powder", "காபி தூள்", "200 g", 140, 150, 4, "Beverages"],
  ["Biscuits", "பிஸ்கட்", "1 pc", 10, 10, 60, "Snacks"],
  ["Mixture", "மிக்சர்", "200 g", 50, 55, 11, "Snacks"],
  ["Bath Soap", "குளியல் சோப்", "1 pc", 38, 42, 24, "Soaps & Body Wash"],
  ["Shampoo Sachet", "ஷாம்பு", "1 pc", 2, 2, 100, "Shampoo & Hair Care"],
  ["Washing Powder", "சலவைத் தூள்", "1 kg", 110, 125, 13, "Washing & Cleaning"],
  ["Dish Wash Bar", "பாத்திரம் கழுவும் சோப்", "1 pc", 20, 22, 3, "Washing & Cleaning"],
  ["Agarbatti", "ஊதுபத்தி", "1 pc", 30, 35, 20, "Pooja Items"],
];
const GST = { Grains: ["5", "1006"], "Dal & Pulses": ["5", "0713"], Oils: ["5", "1512"], "Sugar, Salt & Jaggery": ["5", "1701"], "Masala & Spices": ["5", "0910"], "Nuts & Dry Fruits": ["5", "0801"], Beverages: ["5", "0902"], Snacks: ["5", "1905"], "Soaps & Body Wash": ["5", "3401"], "Shampoo & Hair Care": ["5", "3305"], "Washing & Cleaning": ["18", "3402"], "Pooja Items": ["5", "3307"] };

function seed() {
  const docs = {};
  const now = Date.now();
  const iso = (daysAgo, hour = 10, min = 0) => {
    const d = new Date(now - daysAgo * 86400000);
    d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };
  const day = (daysAgo) => iso(daysAgo).slice(0, 10);
  const today = new Date().toLocaleDateString("en-CA");
  const paidTill = new Date(now + 300 * 86400000).toLocaleDateString("en-CA");
  docs[`shops/${DEMO_UID}`] = {
    shopName: "Demo Stores", ownerName: "Demo Owner", mobile: "9000000000", email: DEMO_EMAIL, address: "12 Bazaar Street", area: "Pallipalayam", district: "Namakkal", pincode: "638008",
    status: "approved", open: true, ownerUid: DEMO_UID, defaultDelivery: "self", createdAt: iso(60), approvedAt: iso(59), role: "Full Pack", plan: "full", planPaidUntil: paidTill,
    upiId: "demostores@okaxis", gstin: "33AAAAA0000A1Z5", gstMode: "regular", loyaltyPer100: 1, pointValue: 1, deliveryFee: 30, minOrder: 100, closeAt: "21:00",
  };
  const list = PRODUCTS.map(([name, nameTa, unit, price, mrp, stock, category], i) => {
    const id = `d${String(i + 1).padStart(2, "0")}`;
    const [gstRate, hsn] = GST[category] || ["", ""];
    const code = `${category.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase()}${String(i + 1).padStart(2, "0")}`;
    docs[`shops/${DEMO_UID}/products/${id}`] = { name, nameTa, unit, price: String(price), mrp: String(mrp), stockQty: stock, category, emoji: "🛒", gstRate, hsn, code, barcode: `89000000${String(i + 1).padStart(5, "0")}`, inStock: true, active: true, productId: "", createdAt: iso(50) };
    return { id, name, unit, price, gstRate, hsn };
  });
  // counter bills: the last 30 days
  let no = 0;
  const custs = [["Kumar", "9000000001"], ["Lakshmi", "9000000002"], ["Selvi", "9000000003"], ["Ravi", "9000000004"], ["", ""], ["", ""]];
  const pays = ["Cash", "Cash", "UPI", "Cash", "UPI", "Card"];
  for (let d = 29; d >= 0; d--) {
    const count = 3 + ((d * 7) % 5);
    for (let k = 0; k < count; k++) {
      no++;
      const pick = [list[(d + k) % list.length], list[(d * 3 + k * 5 + 1) % list.length], list[(k * 11 + d + 2) % list.length]].slice(0, 1 + ((d + k) % 3));
      const items = pick.map((p, j) => ({ name: p.name, unit: p.unit, qty: 1 + ((d + j + k) % 3), price: p.price, ...(p.gstRate ? { gstRate: p.gstRate, hsn: p.hsn } : {}), listingId: p.id, tracked: true }));
      const subtotal = items.reduce((a, x) => a + x.price * x.qty, 0);
      const [customerName, customerPhone] = custs[(d + k) % custs.length];
      docs[`shops/${DEMO_UID}/bills/B-${String(no).padStart(5, "0")}`] = {
        billNo: no, createdAt: iso(d, 9 + ((k * 3) % 11), (k * 17) % 60), items: JSON.stringify(items), subtotal, discount: 0, total: subtotal, payment: pays[(d + k) % pays.length], cashGiven: 0,
        customerName, customerPhone, customerGstin: "", status: "paid", source: "counter", gstMode: "regular", shopGstin: "33AAAAA0000A1Z5",
      };
    }
  }
  docs[`shops/${DEMO_UID}/meta/counter`] = { billNo: no };
  // credit book
  for (const [name, phone, bal] of [["Murugan", "9000000011", 850], ["Kavitha", "9000000012", 420], ["Senthil", "9000000013", 1200]]) {
    docs[`shops/${DEMO_UID}/creditBook/${phone}`] = { name, phone, balance: bal, active: true, updatedAt: iso(2) };
    docs[`shops/${DEMO_UID}/creditEntries/c${phone}`] = { phone, type: "credit", amount: bal, billId: "", mode: "", note: "Opening balance", at: iso(10), by: "" };
  }
  // suppliers + dues
  const sups = [["sup1", "Ganesh Traders", "9000000021", "Rice, dal, sugar"], ["sup2", "Sri Murugan Oils", "9000000022", "Oils"], ["sup3", "Erode Masala Co", "9000000023", "Masala"]];
  for (const [id, name, phone, items] of sups) docs[`shops/${DEMO_UID}/suppliers/${id}`] = { name, phone, items, gstin: "", active: true, createdAt: iso(55) };
  docs[`shops/${DEMO_UID}/supplierDues/due1`] = { supplierId: "sup1", supplierName: "Ganesh Traders", type: "bill", amount: 12500, billNo: "GT-221", mode: "", note: "Rice + dal", day: day(12), at: iso(12), by: "" };
  docs[`shops/${DEMO_UID}/supplierDues/due2`] = { supplierId: "sup1", supplierName: "Ganesh Traders", type: "payment", amount: 8000, billNo: "", mode: "UPI", note: "", day: day(5), at: iso(5), by: "" };
  docs[`shops/${DEMO_UID}/supplierDues/due3`] = { supplierId: "sup2", supplierName: "Sri Murugan Oils", type: "bill", amount: 6400, billNo: "MO-87", mode: "", note: "Oil tins", day: day(8), at: iso(8), by: "" };
  // remembered supplier per product (Order from supplier groups by it)
  try {
    localStorage.setItem(`kv_stock_sup_${DEMO_UID}`, JSON.stringify({ d01: "sup1", d02: "sup1", d03: "sup1", d04: "sup1", d05: "sup1", d09: "sup1", d11: "sup1", d06: "sup2", d07: "sup2", d08: "sup2", d12: "sup3", d13: "sup3", d14: "sup3" }));
  } catch {
    // fine
  }
  // stock-ins (buy rates -> profit)
  list.forEach((p, i) => {
    docs[`shops/${DEMO_UID}/stockIns/si${i}`] = { listingId: p.id, name: p.name, unit: p.unit, qty: 20, buyRate: Math.round(p.price * 0.85 * 100) / 100, total: Math.round(p.price * 0.85 * 20 * 100) / 100, createdAt: iso(20 - (i % 10)), by: "" };
  });
  // expenses
  docs[`shops/${DEMO_UID}/expenses/e1`] = { kind: "rent", amount: 8000, note: "Shop rent", day: `${today.slice(0, 8)}01`, active: true, createdAt: iso(3), by: "" };
  docs[`shops/${DEMO_UID}/expenses/e2`] = { kind: "eb", amount: 1450, note: "EB bill", day: day(4), active: true, createdAt: iso(4), by: "" };
  // staff
  docs[`shops/${DEMO_UID}/workers/w1`] = { name: "Arun", phone: "9000000031", salary: 9000, active: true, createdAt: iso(40) };
  docs[`shops/${DEMO_UID}/workers/w2`] = { name: "Meena", phone: "9000000032", salary: 8000, active: true, createdAt: iso(40) };
  // online orders
  const order = (id, status, daysAgo, name, phone, lines) => {
    const items = lines.map(([i, qty]) => ({ id: `${DEMO_UID}~${list[i].id}`, name: list[i].name, unit: list[i].unit, price: `₹${list[i].price}`, qty }));
    const sub = lines.reduce((a, [i, qty]) => a + list[i].price * qty, 0);
    docs[`orders/${id}`] = { name, phone, address: "5 Gandhi Road, Pallipalayam", userId: "demo-customer", status, paymentMethod: "Cash on Delivery", selectedSlot: "6 PM - 9 PM", shopId: DEMO_UID, shopName: "Demo Stores", deliveryBy: "self", createdAt: iso(daysAgo, 11), items: JSON.stringify(items), total: sub + 30, deliveryFee: 30 };
  };
  order("DEMO001", "Placed", 0, "Priya", "9000000041", [[0, 2], [2, 1], [5, 1]]);
  order("DEMO002", "Processing", 0, "Karthik", "9000000042", [[8, 2], [15, 1]]);
  order("DEMO003", "Delivered", 1, "Divya", "9000000043", [[3, 1], [11, 2], [19, 3]]);
  order("DEMO004", "Delivered", 3, "Ramesh", "9000000044", [[1, 5], [9, 1]]);
  docs["settings/store"] = { shopName: "Kadai Veedhi", gstin: "", upiId: "" };
  return Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, toFields(v)]));
}

// ---------- the fake Firebase ----------
let db = null;
const load = () => {
  if (db) return db;
  try {
    db = new Map(Object.entries(JSON.parse(sessionStorage.getItem(DB_KEY) || "{}")));
  } catch {
    db = new Map();
  }
  return db;
};
const persist = () => {
  try {
    sessionStorage.setItem(DB_KEY, JSON.stringify(Object.fromEntries(db)));
  } catch {
    // too big - keep it in memory for this visit
  }
};
let auto = 0;
const newId = () => `DEMO${Date.now().toString(36)}${(++auto).toString(36)}`.toUpperCase();
const b64 = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const token = () => `${b64({ alg: "none", typ: "JWT" })}.${b64({ user_id: DEMO_UID, sub: DEMO_UID, email: DEMO_EMAIL, exp: 9999999999 })}.demo`;
const docJson = (p) => ({ name: `${ROOT}/${p}`, fields: db.get(p), createTime: "2026-12-01T00:00:00Z", updateTime: new Date().toISOString() });
const children = (parent, coll, deep) =>
  [...db.keys()].filter((p) => {
    const segs = p.split("/");
    if (segs.length % 2) return false;
    if (deep) return segs[segs.length - 2] === coll && (!parent || p.startsWith(`${parent}/`));
    return segs.slice(0, -1).join("/") === (parent ? `${parent}/${coll}` : coll);
  });
const matches = (fields, f) => {
  if (!f) return true;
  if (f.compositeFilter) return f.compositeFilter.op === "OR" ? f.compositeFilter.filters.some((x) => matches(fields, x)) : f.compositeFilter.filters.every((x) => matches(fields, x));
  if (f.unaryFilter) {
    const v = plain(getField(fields, f.unaryFilter.field.fieldPath));
    return f.unaryFilter.op === "IS_NULL" ? v === null : f.unaryFilter.op === "IS_NOT_NULL" ? v !== null && v !== undefined : true;
  }
  const ff = f.fieldFilter;
  const a = plain(getField(fields, ff.field.fieldPath));
  const b = plain(ff.value);
  if (a === undefined) return false;
  switch (ff.op) {
    case "EQUAL": return a === b;
    case "NOT_EQUAL": return a !== b;
    case "LESS_THAN": return a < b;
    case "LESS_THAN_OR_EQUAL": return a <= b;
    case "GREATER_THAN": return a > b;
    case "GREATER_THAN_OR_EQUAL": return a >= b;
    case "IN": return b.includes(a);
    case "NOT_IN": return !b.includes(a);
    case "ARRAY_CONTAINS": return Array.isArray(a) && a.includes(b);
    case "ARRAY_CONTAINS_ANY": return Array.isArray(a) && a.some((x) => b.includes(x));
    default: return true;
  }
};
const applyWrite = (w) => {
  const res = { updateTime: new Date().toISOString() };
  if (w.delete) {
    db.delete(w.delete.split("/documents/")[1]);
    return res;
  }
  if (w.update) {
    const p = w.update.name.split("/documents/")[1];
    const mask = w.updateMask?.fieldPaths;
    const cur = db.get(p) || {};
    db.set(p, mask ? { ...cur, ...Object.fromEntries(mask.map((k) => [k, w.update.fields?.[k]]).filter(([, v]) => v !== undefined)) } : { ...(w.update.fields || {}) });
  }
  const t = w.transform || (w.updateTransforms && { document: w.update.name, fieldTransforms: w.updateTransforms });
  if (t) {
    const p = t.document.split("/documents/")[1];
    const cur = { ...(db.get(p) || {}) };
    res.transformResults = t.fieldTransforms.map((ft) => {
      const old = plain(cur[ft.fieldPath]);
      let nv;
      if (ft.increment) nv = toValue(Math.round(((Number(old) || 0) + Number(plain(ft.increment))) * 1000) / 1000);
      else if (ft.setToServerValue) nv = { timestampValue: new Date().toISOString() };
      else if (ft.appendMissingElements) nv = toValue([...new Set([...(old || []), ...plain({ arrayValue: ft.appendMissingElements })])]);
      else if (ft.removeAllFromArray) {
        const rm = plain({ arrayValue: ft.removeAllFromArray });
        nv = toValue((old || []).filter((x) => !rm.includes(x)));
      } else nv = cur[ft.fieldPath];
      cur[ft.fieldPath] = nv;
      return nv;
    });
    db.set(p, cur);
  }
  return res;
};
const reply = (json, status = 200) => Promise.resolve(new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } }));
const notInDemo = () => reply({ error: { code: 403, message: "Not available in the demo" } }, 403);

function firestore(u, method, body) {
  const path = decodeURIComponent(u.pathname).split("/documents")[1] || "";
  if (path.endsWith(":runQuery")) {
    const parent = path.replace(/:runQuery$/, "").replace(/^\//, "");
    const q = body.structuredQuery || {};
    const from = q.from?.[0] || {};
    let list = children(parent, from.collectionId, !!from.allDescendants).filter((p) => matches(db.get(p), q.where));
    for (const o of [...(q.orderBy || [])].reverse()) {
      const k = o.field.fieldPath;
      const dir = o.direction === "DESCENDING" ? -1 : 1;
      list.sort((a, b) => {
        const x = plain(getField(db.get(a), k));
        const y = plain(getField(db.get(b), k));
        return x === y ? 0 : (x > y ? 1 : -1) * dir;
      });
    }
    if (q.limit) list = list.slice(0, Number(q.limit.value ?? q.limit));
    return reply(list.length ? list.map((p) => ({ document: docJson(p), readTime: new Date().toISOString() })) : [{ readTime: new Date().toISOString() }]);
  }
  if (path.endsWith(":commit")) {
    const out = { writeResults: (body.writes || []).map(applyWrite), commitTime: new Date().toISOString() };
    persist();
    return reply(out);
  }
  if (path.endsWith(":batchGet")) return reply((body.documents || []).map((nm) => { const p = nm.split("/documents/")[1]; return db.has(p) ? { found: docJson(p) } : { missing: nm }; }));
  const p = path.replace(/^\//, "");
  const segs = p ? p.split("/") : [];
  const isDoc = segs.length && segs.length % 2 === 0;
  if (method === "GET") {
    if (isDoc) return db.has(p) ? reply(docJson(p)) : reply({ error: { code: 404, message: "not found", status: "NOT_FOUND" } }, 404);
    const coll = segs.pop();
    return reply({ documents: children(segs.join("/"), coll, false).map(docJson) });
  }
  if (method === "DELETE") {
    db.delete(p);
    persist();
    return reply({});
  }
  if (method === "POST" && !isDoc) {
    const np = `${p}/${u.searchParams.get("documentId") || newId()}`;
    if (db.has(np)) return reply({ error: { code: 409, message: "exists", status: "ALREADY_EXISTS" } }, 409);
    db.set(np, body.fields || {});
    persist();
    return reply(docJson(np));
  }
  if (method === "PATCH" && isDoc) {
    const ex = u.searchParams.get("currentDocument.exists");
    if (ex === "false" && db.has(p)) return reply({ error: { code: 409, message: "exists", status: "ALREADY_EXISTS" } }, 409);
    if (ex === "true" && !db.has(p)) return reply({ error: { code: 404, message: "not found", status: "NOT_FOUND" } }, 404);
    const mask = u.searchParams.getAll("updateMask.fieldPaths");
    const cur = db.get(p) || {};
    db.set(p, mask.length ? { ...Object.fromEntries(Object.entries(cur).filter(([k]) => !mask.includes(k))), ...Object.fromEntries(mask.map((k) => [k, body.fields?.[k]]).filter(([, v]) => v !== undefined)) } : body.fields || {});
    persist();
    return reply(docJson(p));
  }
  return notInDemo();
}

function handle(url, opts = {}) {
  const u = new URL(url, window.location.href);
  const host = u.hostname;
  const method = String(opts.method || "GET").toUpperCase();
  let body = {};
  try {
    body = typeof opts.body === "string" && opts.body.trim().startsWith("{") ? JSON.parse(opts.body) : {};
  } catch {
    body = {};
  }
  if (host === "firestore.googleapis.com") return firestore(u, method, body);
  if (host === "securetoken.googleapis.com") return reply({ id_token: token(), refresh_token: "rt-demo", expires_in: "3600", user_id: DEMO_UID });
  if (host === "identitytoolkit.googleapis.com") {
    if (/accounts:lookup/.test(u.pathname)) return reply({ users: [{ localId: DEMO_UID, email: DEMO_EMAIL, displayName: "Demo Owner" }] });
    return notInDemo();
  }
  if (/workers\.dev$/.test(host)) return reply({ ok: true, sent: 0 });
  if (/firebasestorage|storage\.googleapis/.test(host)) return method === "GET" ? null : notInDemo();
  return null; // not Firebase - the real fetch
}

/** Called once when the site starts (app/_layout.jsx). */
export function initDemo() {
  if (!web()) return;
  if (!isDemo()) {
    // a demo left open in another tab / closed without "Exit demo": put the real login back
    if (localStorage.getItem(BACKUP) !== null && !sessionStorage.getItem(FLAG)) restoreLogin();
    return;
  }
  load();
  const real = window.fetch.bind(window);
  window.fetch = (input, opts) => {
    const url = typeof input === "string" ? input : input?.url || String(input);
    const r = handle(url, opts || {});
    return r || real(input, opts);
  };
}

function restoreLogin() {
  try {
    const b = JSON.parse(localStorage.getItem(BACKUP) || "null");
    if (b?.user) localStorage.setItem("kadai_user", b.user);
    else localStorage.removeItem("kadai_user");
  } catch {
    localStorage.removeItem("kadai_user");
  }
  localStorage.removeItem(BACKUP);
}

/** /shop-demo -> Start: fills the sample shop and opens the shop screen. */
export function startDemo() {
  if (!web()) return;
  if (localStorage.getItem(BACKUP) === null) localStorage.setItem(BACKUP, JSON.stringify({ user: localStorage.getItem("kadai_user") }));
  sessionStorage.setItem(FLAG, "1");
  sessionStorage.setItem(DB_KEY, JSON.stringify(seed()));
  localStorage.setItem("kadai_user", JSON.stringify({ uid: DEMO_UID, email: DEMO_EMAIL, phone: "", displayName: "Demo Owner", isAdmin: false, idToken: token(), refreshToken: "rt-demo", expiresAt: Date.now() + 3650 * 86400000 }));
  window.location.href = "/seller";
}

/** Ends the demo: the sample data goes, the phone's own login comes back. */
export function exitDemo() {
  if (!web()) return;
  sessionStorage.removeItem(FLAG);
  sessionStorage.removeItem(DB_KEY);
  localStorage.removeItem(`kv_stock_sup_${DEMO_UID}`);
  restoreLogin();
  window.location.href = "/shop-demo";
}
