// GST details of a shop (COMMON_APP_PLAN.md, Stage A). A bill / order keeps the details it was made with:
//   gstMode "off" | "regular", shopGstin (the shop's GSTIN then, "" when off).
// A bill from before step A1 has none: it uses the shop's legacyGstin - the GSTIN saved once, at the
// shop's first GST change - or, if that never happened, today's gstin.

/** A shop with no gstMode saved: with a GSTIN it is "regular", without one "off". */
export const gstModeOf = (shop) => shop?.gstMode || (shop?.gstin ? "regular" : "off");

/** The correct form of a GSTIN. Also checked in firestore.rules. */
export const validGstin = (v) => /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(v ?? ""));
/** The shop's GSTIN while its GST is on, "" when off (a shop that turned GST off keeps its number in `gstin`). */
export const gstinNow = (shop) => (gstModeOf(shop) === "off" ? "" : shop?.gstin || "");

/** The shop had a GSTIN before the GST button and never said that it is right (no gstMode saved). */
export const gstToConfirm = (shop) => !!shop?.gstin && !shop.gstMode;

/** Does this product / bill line have a GST rate? "0" is a rate; empty is not, and is never treated as 0%. */
export const hasRate = (v) => String(v ?? "").trim() !== "" && Number.isFinite(Number(v));

/** What to save on a new bill / order. Nothing when the shop's details could not be read. */
export function gstStamp(shop) {
  if (!shop) return {};
  const gstMode = gstModeOf(shop);
  return { gstMode, shopGstin: gstMode === "off" ? "" : shop.gstin || "" };
}

/** The GSTIN to print on this bill / order. */
export const gstinOn = (record, shop) => (record?.gstMode ? record.shopGstin || "" : (shop?.legacyGstin ?? shop?.gstin ?? ""));

/** Saving a shop's details: the old GSTIN, to be kept as legacyGstin, or undefined when there is nothing to keep. */
export const legacyToKeep = (saved, newGstin) => (saved.legacyGstin === undefined && (saved.gstin || "") !== newGstin ? saved.gstin || "" : undefined);
