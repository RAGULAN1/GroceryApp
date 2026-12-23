// The customer's delivery location (District -> Area), chosen first so we can show the shops
// that deliver there. Saved on the device; checkout fills it in.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { DISTRICT_AREAS, deliveryAreasOf, deliversToArea, usesDeliveryAreas } from "./deliveryAreas";
import { isShopOpen, shopAreas, shopDeliversTo } from "./shops";

const KEY = "kv_location";
let current; // undefined = not read yet, null = not chosen
const listeners = new Set();

async function load() {
  if (current !== undefined) return current;
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) || "null");
    current = v?.district && v?.area ? { district: v.district, area: v.area } : null;
  } catch {
    current = null;
  }
  return current;
}

export async function setMyLocation(loc) {
  current = loc?.district && loc?.area ? { district: loc.district, area: loc.area } : null;
  if (current) await AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {});
  else await AsyncStorage.removeItem(KEY).catch(() => {});
  listeners.forEach((fn) => fn(current));
}

/** { district, area } | null (not chosen) | undefined (still loading). */
export function useMyLocation() {
  const [loc, setLoc] = useState(current);
  useEffect(() => {
    listeners.add(setLoc);
    load().then(setLoc);
    return () => listeners.delete(setLoc);
  }, []);
  return loc;
}

/** Does Kadai Veedhi's own shop deliver here? (No areas set in Admin = everywhere.) */
export const kvDeliversTo = (settings, loc) => !!loc && (!usesDeliveryAreas(settings) || deliversToArea(settings, loc.district, loc.area));

/**
 * Districts and areas the customer can choose from: every place Kadai Veedhi or an approved
 * shop delivers to, plus our ready lists for Erode / Namakkal.
 */
export function placesToChoose(settings, shops = []) {
  const map = new Map();
  const add = (district, areas) => {
    if (!district) return;
    const set = map.get(district) || new Set();
    areas.forEach((a) => set.add(a));
    map.set(district, set);
  };
  deliveryAreasOf(settings).forEach((d) => add(d.district, d.areas));
  (shops || []).forEach((s) => shopAreas(s).forEach((d) => add(d.district, d.areas)));
  if (map.size === 0) Object.entries(DISTRICT_AREAS).forEach(([d, areas]) => add(d, areas));
  return [...map.entries()]
    .map(([district, set]) => ({ district, areas: [...set].sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => a.district.localeCompare(b.district));
}

/** Approved, open shops in the customer's district (the shop is there or delivers to an area there). */
export const shopsInDistrict = (shops, loc) => {
  if (!loc) return [];
  const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  return (shops || []).filter((s) => isShopOpen(s) && (same(s.district, loc.district) || shopAreas(s).some((d) => same(d.district, loc.district))));
};

/** Approved, open shops that deliver to this location. */
export const shopsFor = (shops, loc) => (loc ? (shops || []).filter((s) => isShopOpen(s) && shopDeliversTo(s, loc.district, loc.area)) : []);
