// Delivery areas: the owner picks a district, then ticks the areas the shop delivers to
// (Admin -> Store -> Delivery areas). Customers choose District -> Area at checkout.
// Saved in settings/store as `deliveryAreas`: JSON [{ "district": "Erode", "areas": ["Perundurai", ...] }].
// Empty list = the older pincode rule is used instead (lib/storeSettings.js).

/** All 38 districts of Tamil Nadu. */
export const TN_DISTRICTS = [
  "Ariyalur", "Chengalpattu", "Chennai", "Coimbatore", "Cuddalore", "Dharmapuri", "Dindigul", "Erode",
  "Kallakurichi", "Kancheepuram", "Kanniyakumari", "Karur", "Krishnagiri", "Madurai", "Mayiladuthurai",
  "Nagapattinam", "Namakkal", "Nilgiris", "Perambalur", "Pudukkottai", "Ramanathapuram", "Ranipet", "Salem",
  "Sivaganga", "Tenkasi", "Thanjavur", "Theni", "Thoothukudi", "Tiruchirappalli", "Tirunelveli", "Tirupathur",
  "Tiruppur", "Tiruvallur", "Tiruvannamalai", "Tiruvarur", "Vellore", "Viluppuram", "Virudhunagar",
];

/**
 * Ready-made area lists (towns and main localities) for the districts near the shop.
 * For any other district the owner types the area names in Admin.
 */
export const DISTRICT_AREAS = {
  Erode: [
    // Erode city
    "Erode Town", "Brough Road", "Periyar Nagar", "Surampatti", "Veerappanchatram", "Karungalpalayam", "Kollampalayam",
    "Marapalam", "Thindal", "Solar", "Kasipalayam", "Rangampalayam", "Edayankattuvalsu", "Moolapalayam", "Nasiyanur",
    "Villarasampatti", "Lakkapuram", "Vairapalayam", "Teachers Colony", "Sampath Nagar", "Kumalankuttai", "Muthampalayam",
    "Chithode", "Vellode", "Avalpoondurai", "Arachalur", "Ingur",
    // towns
    "Perundurai", "Kanjikoil", "Bhavani", "Ammapettai", "Kavindapadi", "Chennimalai", "Modakkurichi", "Sivagiri",
    "Kodumudi", "Gobichettipalayam", "Nambiyur", "Sathyamangalam", "Anthiyur", "Thalavadi",
  ],
  Namakkal: [
    "Namakkal Town", "Pallipalayam", "Kumarapalayam", "Pallakapalayam", "Padaiveedu", "Tiruchengode", "Elachipalayam",
    "Mallasamudram", "Paramathi", "Paramathi Velur", "Pothanur", "Kabilarmalai", "Jedarpalayam", "Rasipuram",
    "Vennandur", "Namagiripettai", "Mohanur", "Sendamangalam", "Erumapatti", "Puduchatram", "Pandamangalam", "Kolli Hills",
  ],
};

const cleanName = (s) => String(s || "").trim().replace(/\s+/g, " ");

/** Saved text -> [{ district, areas }] (only districts with at least one area). */
export function parseDeliveryAreas(raw) {
  let list = [];
  try {
    list = typeof raw === "string" ? JSON.parse(raw || "[]") : raw || [];
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const d of list) {
    const district = cleanName(d?.district);
    const areas = [...new Set((Array.isArray(d?.areas) ? d.areas : []).map(cleanName).filter(Boolean))];
    if (district && !out.some((x) => x.district === district)) out.push({ district, areas });
  }
  return out;
}

/** Districts the shop delivers to, each with at least one area. */
export const deliveryAreasOf = (settings) => parseDeliveryAreas(settings?.deliveryAreas).filter((d) => d.areas.length > 0);

/** True when the owner has set delivery areas (then checkout asks District -> Area). */
export const usesDeliveryAreas = (settings) => deliveryAreasOf(settings).length > 0;

export const deliversToArea = (settings, district, area) =>
  deliveryAreasOf(settings).some((d) => d.district === district && d.areas.includes(area));

/** Finds a delivery area named in a piece of text (e.g. the address found from a map pin). */
export function findAreaInText(settings, text) {
  const hay = ` ${String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  let best = null;
  for (const d of deliveryAreasOf(settings)) {
    for (const a of d.areas) {
      const needle = ` ${a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
      if (hay.includes(needle) && (!best || a.length > best.area.length)) best = { district: d.district, area: a };
    }
  }
  return best;
}
