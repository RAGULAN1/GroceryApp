// Product "types" inside each category, so customers can go
//   Masala & Spices  ->  Chilli Powder  ->  every brand of chilli powder on one page.
// typeOf(product) uses product.type if set, otherwise the first matching rule below
// (keywords are matched against the lower-case English name), otherwise the product
// name without its brand (e.g. "Ragi (Finger Millet)").
import { brandOf } from "./brands";

// [type, Tamil, keywords...] - order matters (first match wins)
const RULES = {
  Grains: [
    ["Wheat Atta", "கோதுமை மாவு", "atta", "wheat flour"],
    ["Maida", "மைதா", "maida"],
    ["Rava & Sooji", "ரவை", "rava"],
    ["Besan", "கடலை மாவு", "besan"],
    ["Rice & Other Flours", "அரிசி & பிற மாவு", "flour"],
    ["Basmati Rice", "பாஸ்மதி அரிசி", "basmati"],
    ["Ponni & Other Rice", "பொன்னி & பிற அரிசி", "rice"],
    ["Oats & Poha", "ஓட்ஸ் & அவல்", "oats", "poha"],
  ],
  "Dal & Pulses": [
    ["Toor Dal", "துவரம் பருப்பு", "toor"],
    ["Urad Dal", "உளுத்தம் பருப்பு", "urad"],
    ["Moong Dal", "பாசிப் பருப்பு", "moong"],
    ["Chana Dal", "கடலைப் பருப்பு", "chana dal"],
    ["Masoor Dal", "மசூர் பருப்பு", "masoor"],
    ["Pottukadalai", "பொட்டுக்கடலை", "fried gram", "pottukadalai"],
    ["Chickpeas (Kondakadalai)", "கொண்டைக்கடலை", "chole", "black chana", "kondakadalai"],
    ["Green Gram & Horse Gram", "பச்சைப் பயறு & கொள்ளு", "green gram", "horse gram"],
  ],
  Oils: [
    ["Deepam Oil", "தீப எண்ணெய்", "deepam"],
    ["Sunflower Oil", "சூரியகாந்தி எண்ணெய்", "sunflower"],
    ["Sesame Oil (Gingelly)", "நல்லெண்ணெய்", "sesame", "gingelly"],
    ["Groundnut Oil", "கடலை எண்ணெய்", "groundnut"],
    ["Coconut Oil", "தேங்காய் எண்ணெய்", "coconut"],
    ["Mustard Oil", "கடுகு எண்ணெய்", "mustard"],
    ["Other Cooking Oils", "பிற சமையல் எண்ணெய்", "oil"],
  ],
  "Masala & Spices": [
    ["Kulambu & Kurma Powders", "குழம்பு & குருமா பொடிகள்", "pulikulambu", "vathal powder", "kuruma", "kurma", "curry powder", "country chicken gravy"],
    ["Kulambu Chilli Powder", "குழம்பு மிளகாய் தூள்", "kulambu"],
    ["Idli Chilli Powder", "இட்லி மிளகாய் பொடி", "idli chilli"],
    ["Chilli Powder", "மிளகாய் தூள்", "chilli powder", "deggi mirch"],
    ["Turmeric Powder", "மஞ்சள் தூள்", "turmeric"],
    ["Coriander Powder", "மல்லித் தூள்", "coriander"],
    ["Pepper", "மிளகு", "pepper"],
    ["Sambar Powder", "சாம்பார் பொடி", "sambar"],
    ["Rasam Powder", "ரசப் பொடி", "rasam"],
    ["Garam Masala", "கரம் மசாலா", "garam"],
    ["Chicken 65 Masala", "சிக்கன் 65 மசாலா", "chicken 65"],
    ["Chicken Masala", "சிக்கன் மசாலா", "chicken masala"],
    ["Mutton & Meat Masala", "மட்டன் மசாலா", "mutton", "meat masala"],
    ["Fish Masala", "மீன் மசாலா", "fish"],
    ["Biryani Masala", "பிரியாணி மசாலா", "biryani", "briyani"],
    ["Chana Masala", "சன்னா மசாலா", "channa", "chhole"],
    ["Cumin & Aniseed Powder", "சீரகம் & சோம்புத் தூள்", "cumin powder", "aniseed powder"],
    ["Other Masala Mixes", "பிற மசாலா கலவைகள்", "bisibelebath", "chaat", "chat masala", "kitchen king", "pav bhaji", "sabji"],
    ["Whole Spices", "முழு மசாலா பொருட்கள்", "cumin", "cardamom", "cinnamon", "cloves", "fennel", "fenugreek", "mustard seeds", "star anise", "dry red chilli", "bay leaf"],
    ["Asafoetida", "பெருங்காயம்", "asafoetida", "perungayam"],
  ],
  "Sugar, Salt & Jaggery": [
    ["Salt", "உப்பு", "salt"],
    ["Sugar", "சர்க்கரை", "sugar"],
    ["Jaggery", "வெல்லம்", "jaggery"],
    ["Honey", "தேன்", "honey"],
  ],
  "Pickles & Ready Mixes": [
    ["Rice Mix Powders", "சாதப் பொடிகள்", "rice powder", "puliyodharai", "puliogare"],
    ["Bajji & Bonda Mix", "பஜ்ஜி & போண்டா மாவு", "bajji", "bonda"],
    ["Thokku", "தொக்கு", "thokku"],
    ["Mango Pickle", "மாங்காய் ஊறுகாய்", "mango pickle", "mango avakai", "mango ginger"],
    ["Lemon Pickle", "எலுமிச்சை ஊறுகாய்", "lemon pickle", "lime pickle"],
    ["Garlic Pickle", "பூண்டு ஊறுகாய்", "garlic pickle"],
    ["Appalam", "அப்பளம்", "appalam"],
    ["Podi", "பொடி", "podi", "chutney powder"],
    ["Ginger Garlic Paste", "இஞ்சி பூண்டு விழுது", "ginger garlic"],
    ["Other Pickles", "பிற ஊறுகாய்கள்", "pickle"],
  ],
  "Instant Foods": [
    ["Noodles", "நூடுல்ஸ்", "noodles"],
    ["Vermicelli (Semiya)", "சேமியா", "vermicelli"],
    ["Idli & Dosa Mix", "இட்லி & தோசை மிக்ஸ்", "idli mix", "dosa mix", "rava idli"],
    ["Gulab Jamun Mix", "குலாப் ஜாமூன் மிக்ஸ்", "gulab"],
    ["Upma & Poha", "உப்புமா & அவல்", "upma", "instant poha"],
    ["Sauces & Ketchup", "சாஸ் & கெட்சப்", "sauce", "ketchup", "chutney"],
    ["Breakfast Cereals", "காலை உணவு தானியம்", "flakes"],
    ["Pasta", "பாஸ்தா", "pasta"],
    ["Soup", "சூப்", "soup"],
  ],
  Snacks: [
    ["Chocolates", "சாக்லேட்", "dairy milk", "5 star", "kitkat"],
    ["Chips & Namkeen", "சிப்ஸ் & காரவகை", "chips", "chipps", "lays", "pringles", "bingo", "kurkure", "bhujia", "moong dal", "mixture", "murukku", "popcorn"],
    ["Biscuits", "பிஸ்கட்", "biscuit", "bikis", "bourbon", "digestive", "jim jam", "50-50", "little hearts", "hide & seek", "monaco", "krackjack", "dark fantasy", "mom's magic", "parle g", "marie", "good day", "oreo"],
  ],
  Beverages: [
    ["Green Tea", "கிரீன் டீ", "green tea"],
    ["Tea", "டீ", "tea"],
    ["Coffee", "காபி", "coffee", "bru", "nescafe"],
    ["Health Drinks", "சத்து பானம்", "boost", "bournvita", "complan", "horlicks"],
    ["Soft Drinks", "குளிர்பானம்", "coca", "pepsi", "sprite", "limca"],
    ["Juices & Drink Mixes", "பழச்சாறு", "frooti", "juice", "maaza", "tang"],
    ["Water", "தண்ணீர்", "water"],
  ],
  "Soaps & Body Wash": [
    ["Hand Wash", "ஹேண்ட் வாஷ்", "hand wash"],
    ["Body Wash", "பாடி வாஷ்", "body wash"],
    ["Sanitizer & Antiseptic", "சானிடைசர் & கிருமிநாசினி", "sanitizer", "savlon"],
    ["Talcum Powder", "டால்கம் பவுடர்", "talc"],
    ["Bath Soap", "குளியல் சோப்", "soap"],
  ],
  "Shampoo & Hair Care": [
    ["Seeyakai Powder", "சீயக்காய் தூள்", "hair wash powder", "seeyakai"],
    ["Shampoo", "ஷாம்பு", "shampoo", "head & shoulders", "clinic plus"],
    ["Hair Oil", "தலை எண்ணெய்", "oil"],
  ],
  "Washing & Cleaning": [
    ["Detergent Bar", "சலவை சோப்", "detergent bar", "rin"],
    ["Dishwash", "பாத்திரம் கழுவும் பொருள்", "dishwash", "vim", "exo", "pril", "pitambari", "shining"],
    ["Fabric Care", "துணி பராமரிப்பு", "softener", "conditioner", "whitener", "ujala", "stain"],
    ["Detergent Powder", "சலவைத் தூள்", "detergent", "surf", "ariel", "tide", "ghadi", "wheel", "sunlight"],
  ],
  "Home Cleaning": [
    ["Toilet Cleaner", "டாய்லெட் கிளீனர்", "toilet", "harpic", "domex"],
    ["Floor Cleaner", "தரை கிளீனர்", "floor", "phenyl"],
    ["Mosquito & Insect Repellent", "கொசு & பூச்சி விரட்டி", "good knight", "all out", "mosquito", "mortein", "hit ", "cockroach"],
    ["Glass Cleaner", "கண்ணாடி கிளீனர்", "glass"],
    ["Matchbox", "தீப்பெட்டி", "matchbox"],
    ["Air Freshener", "ஏர் ஃப்ரெஷ்னர்", "air freshener", "odonil"],
    ["Cleaning Tools", "சுத்தம் செய்யும் கருவிகள்", "mop", "broom", "scrubber", "scotch", "dustbin", "garbage"],
  ],
  "Pooja Items": [["Agarbatti", "அகர்பத்தி", "agarbath", "agarbatti"]],
  "Dental Care": [
    ["Toothbrush", "பல் துலக்கி", "toothbrush"],
    ["Toothpaste", "பற்பசை", "toothpaste", "paste", "colgate", "pepsodent", "sensodyne", "closeup", "meswak", "vicco", "vedshakti"],
  ],
};

const cache = new Map();

/** The website type a product name falls under by the rules above, or null (no rule matches). */
export function ruleType(name, category) {
  const lower = String(name || "").toLowerCase();
  const rule = (RULES[category] || []).find(([, , ...kw]) => kw.some((k) => lower.includes(k)));
  return rule ? { name: rule[0], ta: rule[1] } : null;
}

/** { name, ta } of a product's type within its category. */
export function typeInfo(product) {
  if (!product) return { name: "", ta: "" };
  const key = `${product.id}|${product.name}|${product.category}|${product.type || ""}`;
  if (cache.has(key)) return cache.get(key);
  let info = null;
  if (product.type) info = { name: product.type, ta: product.typeTa || "" };
  if (!info) info = ruleType(product.name, product.category);
  if (!info) {
    // Fallback: the name without its brand, e.g. "Sakthi Cumin" -> "Cumin"
    const brand = brandOf(product);
    let name = String(product.name || "");
    if (brand && name.toLowerCase().startsWith(brand.toLowerCase() + " ")) name = name.slice(brand.length + 1);
    let ta = String(product.nameTa || "");
    info = { name, ta: brand ? "" : ta };
  }
  cache.set(key, info);
  return info;
}

export const typeOf = (product) => typeInfo(product).name;

/**
 * Types in a list of products: [{ name, ta, count, minPrice, products }], in rule order,
 * then the rest alphabetically.
 */
export function typesIn(products, category) {
  const map = new Map();
  for (const p of products) {
    const t = typeInfo(p);
    if (!t.name) continue;
    if (!map.has(t.name)) map.set(t.name, { name: t.name, ta: t.ta, count: 0, minPrice: Infinity, products: [] });
    const row = map.get(t.name);
    row.count += 1;
    row.products.push(p);
    if (!row.ta && t.ta) row.ta = t.ta;
    const price = parseFloat(String(p.price).replace(/[^\d.]/g, ""));
    if (Number.isFinite(price)) row.minPrice = Math.min(row.minPrice, price);
  }
  const order = (RULES[category] || []).map((r) => r[0]);
  return [...map.values()].sort((a, b) => {
    const ia = order.indexOf(a.name);
    const ib = order.indexOf(b.name);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return a.name.localeCompare(b.name);
  });
}
