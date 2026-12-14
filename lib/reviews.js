// Customer ratings & reviews (Firestore "reviews" collection).
// One review per customer per product: document id = <userId>_<productId>, so writing again updates it.
// Anyone can read reviews; only the signed-in customer can write their own (see firestore.rules).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY, authFetch, hasValidSession } from "./session";

const str = (f) => f?.stringValue ?? "";
const int = (f) => parseInt(f?.integerValue ?? f?.doubleValue ?? 0, 10) || 0;

function parse(doc) {
  const f = doc.fields || {};
  return {
    id: doc.name.split("/").pop(),
    productId: str(f.productId),
    userId: str(f.userId),
    name: str(f.name) || "Customer",
    rating: Math.min(5, Math.max(1, int(f.rating))),
    text: str(f.text),
    createdAt: str(f.createdAt),
  };
}

async function fetchAll() {
  const all = [];
  let pageToken = "";
  do {
    const res = await fetch(`${BASE_URL}/reviews?key=${FIREBASE_API_KEY}&pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`);
    if (!res.ok) break;
    const json = await res.json();
    (json.documents || []).forEach((d) => all.push(parse(d)));
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return all;
}

// ---- shared cache ----
let byProduct = null; // productId -> reviews[]
let inflight = null;
const listeners = new Set();

function setAll(list) {
  byProduct = {};
  for (const r of list) (byProduct[r.productId] ||= []).push(r);
  Object.values(byProduct).forEach((arr) => arr.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  listeners.forEach((fn) => fn(byProduct));
}

export function refreshReviews() {
  inflight = fetchAll()
    .then(setAll)
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function useAllReviews() {
  const [map, setMap] = useState(byProduct || {});
  useEffect(() => {
    listeners.add(setMap);
    if (byProduct) setMap(byProduct);
    else if (!inflight) refreshReviews();
    return () => listeners.delete(setMap);
  }, []);
  return map;
}

/** { average, count, stars: {5: n, 4: n, ...} } for a product. */
export function summarize(list = []) {
  const stars = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  list.forEach((r) => (stars[r.rating] += 1));
  const count = list.length;
  const average = count ? list.reduce((s, r) => s + r.rating, 0) / count : 0;
  return { average, count, stars };
}

/** Rating summary for one product (for product cards). */
export function useRatingSummary(productId) {
  const map = useAllReviews();
  return summarize(map[productId]);
}

/** All reviews of one product, newest first, plus the summary. */
export function useProductReviews(productId) {
  const map = useAllReviews();
  const list = map[productId] || [];
  return { list, ...summarize(list) };
}

/** Rating summaries for every product (for sorting/filtering by rating). */
export function useAllRatings() {
  const map = useAllReviews();
  const out = {};
  for (const [id, list] of Object.entries(map)) out[id] = summarize(list);
  return out;
}

/** Saves (or updates) the signed-in customer's review. Returns { ok, needLogin, error }. */
export async function submitReview(productId, rating, text) {
  const raw = await AsyncStorage.getItem("kadai_user");
  const user = raw ? JSON.parse(raw) : null;
  if (!user?.uid || !(await hasValidSession())) return { ok: false, needLogin: true };
  const id = `${user.uid}_${productId}`;
  const res = await authFetch(`${BASE_URL}/reviews/${encodeURIComponent(id)}?key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        productId: { stringValue: productId },
        userId: { stringValue: user.uid },
        name: { stringValue: String(user.displayName || "Customer").split("@")[0].slice(0, 40) },
        rating: { integerValue: String(Math.min(5, Math.max(1, Math.round(rating)))) },
        text: { stringValue: String(text || "").trim().slice(0, 1000) },
        createdAt: { stringValue: new Date().toISOString() },
      },
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err?.error?.message || `Error ${res.status}` };
  }
  await refreshReviews();
  return { ok: true };
}
