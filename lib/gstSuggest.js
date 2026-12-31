// Suggested GST rate + HSN for each built-in category (GST rates from 22 Sep 2025: 0 / 5 / 18 / 40%).
// Only a suggestion for shops with a GSTIN - the shop checks and changes it per product (My products -> ⋯ More).
// Kadai Veedhi does not sell products itself; each shop charges GST under its own GSTIN.
// note: the common exception in that category (shown next to the suggestion).
export const GST_SUGGEST = {
  Grains: { rate: "5", hsn: "1006", note: "Loose (not packed) rice / atta: 0%" },
  Millets: { rate: "5", hsn: "1008", note: "Loose (not packed): 0%" },
  "Dal & Pulses": { rate: "5", hsn: "0713", note: "Loose (not packed): 0%" },
  "Nuts & Dry Fruits": { rate: "5", hsn: "0801" },
  Oils: { rate: "5", hsn: "1512" },
  "Masala & Spices": { rate: "5", hsn: "0910" },
  "Sugar, Salt & Jaggery": { rate: "5", hsn: "1701", note: "Salt: 0% (HSN 2501). Loose jaggery: 0%" },
  "Pickles & Ready Mixes": { rate: "5", hsn: "2001" },
  "Instant Foods": { rate: "5", hsn: "1902" },
  Snacks: { rate: "5", hsn: "1905" },
  Beverages: { rate: "5", hsn: "0902", note: "Soft drinks (cola, soda): 40% (HSN 2202)" },
  "Soaps & Body Wash": { rate: "5", hsn: "3401" },
  "Shampoo & Hair Care": { rate: "5", hsn: "3305" },
  "Washing & Cleaning": { rate: "18", hsn: "3402" },
  "Home Cleaning": { rate: "18", hsn: "3808" },
  "Pooja Items": { rate: "5", hsn: "3307", note: "Kumkum, vibhuti, flowers: often 0%" },
  "Dental Care": { rate: "5", hsn: "3306" },
};

/** The suggestion for a product's category, or null. */
export const gstSuggestion = (category) => GST_SUGGEST[category] || null;
