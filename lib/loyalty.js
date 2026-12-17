// Loyalty points (PLAN.md): earn on every Kadai Veedhi order, use them as a discount at checkout.
// Firestore loyalty/<uid> = { points, updatedAt } - only the owner changes it (when accepting / cancelling
// an order); each customer reads their own. Settings: pointsPer100, pointValue, maxPointsPercent, loyaltyOn.
import { useEffect, useState } from "react";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "./session";
import { myUid } from "./shops";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;

export const pointsEarned = (amount, s) => (s.loyaltyOn === false ? 0 : Math.floor((Number(amount) || 0) / 100) * (Number(s.pointsPer100) || 1));

/** Points the customer may use on an order of `cartTotal`, and the ₹ discount they give. */
export function pointsToUse(points, cartTotal, s) {
  const value = Number(s.pointValue) || 1;
  const maxRs = Math.floor(((Number(s.maxPointsPercent) || 20) / 100) * cartTotal);
  const use = Math.max(0, Math.min(Math.floor(points), Math.floor(maxRs / value)));
  return { points: use, discount: use * value };
}

export async function fetchMyPoints() {
  const uid = await myUid();
  if (!uid) return 0;
  const res = await authFetch(`${BASE_URL}/loyalty/${uid}?key=${FIREBASE_API_KEY}`);
  if (!res.ok) return 0;
  return Number((await res.json()).fields?.points?.integerValue) || 0;
}

export function useMyPoints() {
  const [points, setPoints] = useState(0);
  useEffect(() => {
    fetchMyPoints()
      .then(setPoints)
      .catch(() => {});
  }, []);
  return points;
}

/** Owner: adds (or with a minus number removes) points for a customer. Returns the new total. */
export async function changePoints(uid, delta) {
  if (!uid || !delta) return null;
  const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          transform: {
            document: `${DOC_ROOT}/loyalty/${uid}`,
            fieldTransforms: [
              { fieldPath: "points", increment: { integerValue: String(Math.round(delta)) } },
              { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" },
            ],
          },
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Could not change points (${res.status})`);
  return Number((await res.json()).writeResults?.[0]?.transformResults?.[0]?.integerValue) || 0;
}
