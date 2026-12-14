// Shop-wide settings and design tokens for the customer site.
// Edit the text here to change the announcement bar, trust strip and footer.

export const COLORS = {
  green: "#1A2E1A", // primary dark green
  greenSoft: "#E8F1E4",
  terracotta: "#C4622D", // accent / prices
  terracottaSoft: "#FBEADF",
  cream: "#FAF7F0", // page background
  white: "#FFFFFF",
  text: "#1A2E1A",
  muted: "#6B7468",
  border: "#E7E2D6",
  danger: "#B3261E",
};

// Fixed brand basics. Everything the shop owner may want to change (contact details, delivery fee,
// slots, pincodes, payment methods, announcement, policies) is edited in Admin -> Store
// and read with useStoreSettings() from lib/storeSettings.js.
export const STORE = {
  name: "Kadai Veedhi",
  tagline: "Quality groceries at your doorstep",
  deliveryFee: 40,
  deliverySlots: ["9 AM - 12 PM", "12 PM - 3 PM", "3 PM - 6 PM", "6 PM - 9 PM"],
  announcement: "Groceries delivered in 2 hours  ·  Pick a slot from 9 AM to 9 PM",
};

// Public web address of the shop. Change this one line if the domain changes.
export const SITE_URL = "https://kadaiveedhistore.com";
export const SITE_DESCRIPTION =
  "Kadai Veedhi - online grocery store in Tamil Nadu. Order rice, dal, millets, nuts & dry fruits, oils, masala, pickles, snacks, soaps and household essentials. Delivered in 2 hours in your chosen slot.";

// Max width of page content on large screens.
export const MAX_WIDTH = 1200;
// Screens at least this wide get the desktop header/footer and no bottom tab bar.
export const WIDE_BREAKPOINT = 900;
