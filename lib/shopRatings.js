// Shop ratings: after a partner shop's order is delivered, the customer gives 1-5 stars (+ comment).
// Firestore shopRatings/<orderId> (one per order). firestore.rules checks that the order is the
// customer's own, delivered, and from that shop. Averages are worked out here (free plan, no server).
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";
import { myUid } from "./shops";

export async function rateShop({ orderId, shopId, stars, comment, name }) {
  const s = Math.max(1, Math.min(5, Math.round(Number(stars) || 0)));
  const uid = await myUid();
  if (!uid) throw new Error("Please log in first.");
  const res = await authFetch(`${BASE_URL}/shopRatings/${orderId}?currentDocument.exists=false&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        orderId: { stringValue: orderId },
        shopId: { stringValue: shopId },
        stars: { integerValue: String(s) },
        comment: { stringValue: String(comment || "").trim().slice(0, 300) },
        name: { stringValue: String(name || "").trim().split(" ")[0].slice(0, 30) },
        createdAt: { stringValue: new Date().toISOString() },
        userId: { stringValue: uid }, // firestore.rules: must be the customer who placed this order
      },
    }),
  });
  if (res.status === 409 || res.status === 400) throw new Error("You already rated this order.");
  if (!res.ok) throw new Error(`Could not save your rating (${res.status}).`);
}

/** All ratings of a shop (newest first). */
export async function fetchShopRatings(shopId) {
  const res = await fetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "shopRatings" }],
        where: { fieldFilter: { field: { fieldPath: "shopId" }, op: "EQUAL", value: { stringValue: shopId } } },
        limit: 500,
      },
    }),
  });
  if (!res.ok) return [];
  return (await res.json())
    .filter((r) => r.document)
    .map((r) => {
      const f = r.document.fields || {};
      return {
        id: r.document.name.split("/").pop(),
        stars: Number(f.stars?.integerValue) || 0,
        comment: f.comment?.stringValue || "",
        name: f.name?.stringValue || "",
        createdAt: f.createdAt?.stringValue || "",
      };
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

const cache = new Map(); // shopId -> Promise<{ average, count, list }>
export function summaryOf(list) {
  const count = list.length;
  return { count, average: count ? Math.round((list.reduce((s, r) => s + r.stars, 0) / count) * 10) / 10 : 0, list };
}

/** { average, count, list } for a shop (cached for this visit). */
export function useShopRating(shopId) {
  const [data, setData] = useState({ average: 0, count: 0, list: [] });
  useEffect(() => {
    if (!shopId) return undefined;
    let alive = true;
    if (!cache.has(shopId)) cache.set(shopId, fetchShopRatings(shopId).then(summaryOf));
    cache.get(shopId).then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, [shopId]);
  return data;
}

/** Forget the cached rating of a shop (after the customer rates it). */
export const refreshShopRating = (shopId) => cache.delete(shopId);
