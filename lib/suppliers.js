// Supplier master (MASTER_CRUD.md Step 2). PRIVATE lists - never in "masters" (anyone can read that):
//   Kadai Veedhi:  suppliers/<id>
//   a shop:        shops/<shopId>/suppliers/<id>   (only that shop, its team with the Products tick, and the Super Admin)
// Fields: name (1-60 letters), phone (10-digit mobile), items (note, e.g. "Rice, dal"), gstin, active, createdAt, updatedAt.
// Remove = active false (Restore brings it back). Used by Admin -> Master -> Suppliers, the shop's Suppliers page
// and "Order from distributor" (components/admin/DistributorOrder.jsx).
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

const base = (shopId) => (shopId ? `${BASE_URL}/shops/${encodeURIComponent(shopId)}/suppliers` : `${BASE_URL}/suppliers`);
const str = (f) => f?.stringValue || "";

export const cleanPhone = (p) => String(p || "").replace(/\D/g, "").slice(-10);
export const isMobile = (p) => /^[6-9]\d{9}$/.test(cleanPhone(p));

function parse(doc) {
  const f = doc.fields || {};
  return {
    id: doc.name.split("/").pop(),
    name: str(f.name),
    phone: str(f.phone),
    items: str(f.items),
    gstin: str(f.gstin),
    active: f.active?.booleanValue !== false,
    createdAt: str(f.createdAt),
  };
}

const failed = async (res, what) => {
  const j = await res.json().catch(() => ({}));
  const msg = j?.error?.message || "";
  return new Error(/PERMISSION|403/.test(msg + res.status) ? `You do not have permission to ${what}.` : `Could not ${what} (${res.status}).`);
};

/** Every supplier of Kadai Veedhi (no shopId) or of one shop, by name. */
export async function loadSuppliers(shopId = "") {
  const res = await authFetch(`${base(shopId)}?key=${FIREBASE_API_KEY}&pageSize=300`);
  if (res.status === 404) return [];
  if (!res.ok) throw await failed(res, "load the suppliers");
  return ((await res.json()).documents || []).map(parse).sort((a, b) => a.name.localeCompare(b.name));
}

/** "" when fine, else what is wrong (English; the shop screen translates it). */
export function supplierProblem(s, list = []) {
  const name = String(s.name || "").trim();
  if (!name) return "Type the supplier's name.";
  if (name.length > 60) return "The name can have up to 60 letters.";
  if (!isMobile(s.phone)) return "Type a 10-digit mobile number.";
  const twin = list.find((x) => x.id !== s.id && x.name.trim().toLowerCase() === name.toLowerCase());
  if (twin) return twin.active ? `"${twin.name}" is already in the list.` : `"${twin.name}" was removed - restore it below.`;
  return "";
}

/** Adds (no id) or changes (with id) a supplier. Returns the saved supplier. */
export async function saveSupplier(shopId, s) {
  const now = new Date().toISOString();
  const fields = {
    name: { stringValue: String(s.name || "").trim().slice(0, 60) },
    phone: { stringValue: cleanPhone(s.phone) },
    items: { stringValue: String(s.items || "").trim().slice(0, 200) },
    gstin: { stringValue: String(s.gstin || "").trim().toUpperCase().slice(0, 15) },
    updatedAt: { stringValue: now },
  };
  if (!s.id) {
    fields.active = { booleanValue: true };
    fields.createdAt = { stringValue: now };
    const res = await authFetch(`${base(shopId)}?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
    if (!res.ok) throw await failed(res, "save");
    return parse(await res.json());
  }
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${base(shopId)}/${s.id}?key=${FIREBASE_API_KEY}&${mask}&currentDocument.exists=true`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw await failed(res, "save");
  return parse(await res.json());
}

/** Remove (hide, can be restored) or restore. */
export async function setSupplierActive(shopId, id, active) {
  const fields = { active: { booleanValue: !!active }, updatedAt: { stringValue: new Date().toISOString() } };
  const res = await authFetch(`${base(shopId)}/${id}?key=${FIREBASE_API_KEY}&updateMask.fieldPaths=active&updateMask.fieldPaths=updatedAt&currentDocument.exists=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw await failed(res, active ? "restore" : "remove");
}

/** Owner only (🗑 Bin): deletes a Kadai Veedhi supplier for good. */
export async function deleteSupplier(id) {
  const res = await authFetch(`${base("")}/${id}?key=${FIREBASE_API_KEY}`, { method: "DELETE" });
  if (!res.ok) throw await failed(res, "delete");
}
