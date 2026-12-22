// 🗑 Bin (Admin -> Bin, owner only).
// "Remove" anywhere (Admin, staff, shops) moves things here instead of deleting them:
//   bin/<id> = { kind, label, docs: JSON [{ path, fields }], by, byUid, at }
// The owner can Restore (puts the documents back exactly) or Delete for good. Nobody else can.
// Master list entries and built-in products / combos are "removed" with a flag instead
// (active = false / deleted = true); the Bin shows them too (lib/binList.js does the listing).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BASE_URL, FIREBASE_API_KEY, authFetch, getIdToken } from "./session";

/** "projects/.../documents/shops/x" or a full URL -> "shops/x" */
export const relPath = (p) => String(p || "").replace(/^.*\/documents\//, "");

async function whoAmI() {
  let uid = "";
  try {
    const token = await getIdToken();
    const part = String(token || "").split(".")[1] || "";
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    uid = json.user_id || json.sub || "";
  } catch {
    // keep going without the uid
  }
  let name = "";
  for (const key of ["kadai_admin", "kadai_rider", "kadai_user"]) {
    try {
      const s = JSON.parse((await AsyncStorage.getItem(key)) || "null");
      if (s && (!uid || s.uid === uid)) {
        name = s.isStaff === false || s.isAdmin ? "Admin" : s.displayName || s.shopName || s.email || "";
        if (!uid) uid = s.uid || "";
        break;
      }
    } catch {
      // ignore
    }
  }
  return { uid, name };
}

const failed = async (res, what) => {
  const j = await res.json().catch(() => ({}));
  const msg = j?.error?.message || "";
  return new Error(/PERMISSION|403/.test(msg + res.status) ? `You do not have permission to ${what}.` : `Could not ${what} (${res.status}).`);
};

/**
 * Moves documents to the Bin: copies them into bin/<id>, then deletes them.
 * paths: Firestore paths ("staff/abc" or full names); the first one must exist. Others are optional extras
 * (a photo, a phone-number link) that come back with it on Restore.
 */
export async function moveToBin({ kind, label, paths }) {
  const docs = [];
  for (const [i, p] of paths.entries()) {
    const path = relPath(p);
    const res = await authFetch(`${BASE_URL}/${path}?key=${FIREBASE_API_KEY}`);
    if (res.status === 404) {
      if (i === 0) throw new Error("It was already removed.");
      continue;
    }
    if (!res.ok) throw await failed(res, "remove this");
    docs.push({ path, fields: (await res.json()).fields || {} });
  }
  const me = await whoAmI();
  const add = await authFetch(`${BASE_URL}/bin?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: kind },
        label: { stringValue: String(label || "").slice(0, 120) },
        docs: { stringValue: JSON.stringify(docs) },
        by: { stringValue: me.name },
        byUid: { stringValue: me.uid },
        at: { stringValue: new Date().toISOString() },
      },
    }),
  });
  if (!add.ok) throw await failed(add, "remove this");
  const binName = relPath((await add.json()).name);
  for (const [i, d] of docs.entries()) {
    const del = await authFetch(`${BASE_URL}/${d.path}?key=${FIREBASE_API_KEY}`, { method: "DELETE" });
    if (!del.ok && i === 0) {
      // could not remove the thing itself - take it out of the Bin again
      await authFetch(`${BASE_URL}/${binName}?key=${FIREBASE_API_KEY}`, { method: "DELETE" }).catch(() => {});
      throw await failed(del, "remove this");
    }
  }
  return binName;
}

const parseBin = (doc) => {
  const f = doc.fields || {};
  const s = (k) => f[k]?.stringValue || "";
  let docs = [];
  try {
    docs = JSON.parse(s("docs") || "[]");
  } catch {
    docs = [];
  }
  return { id: doc.name.split("/").pop(), kind: s("kind"), label: s("label"), docs, by: s("by"), at: s("at") };
};

/** Owner: everything in the Bin (newest first). */
export async function fetchBin() {
  const out = [];
  let pageToken = "";
  do {
    const res = await authFetch(`${BASE_URL}/bin?key=${FIREBASE_API_KEY}&pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`);
    if (!res.ok) throw await failed(res, "open the Bin");
    const j = await res.json();
    (j.documents || []).forEach((d) => out.push(parseBin(d)));
    pageToken = j.nextPageToken || "";
  } while (pageToken);
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Owner: puts the documents back as they were and takes the item out of the Bin. */
export async function restoreFromBin(item) {
  for (const [i, d] of item.docs.entries()) {
    const res = await authFetch(`${BASE_URL}/${d.path}?key=${FIREBASE_API_KEY}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields: d.fields }),
    });
    if (!res.ok && i === 0) throw await failed(res, "restore this");
  }
  await deleteForever(item);
}

/** Owner: deletes it for good (the documents are already gone; this removes the Bin copy). */
export async function deleteForever(item) {
  const res = await authFetch(`${BASE_URL}/bin/${item.id}?key=${FIREBASE_API_KEY}`, { method: "DELETE" });
  if (!res.ok) throw await failed(res, "delete this");
}

