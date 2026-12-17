// Turns a typed / spoken / photo-read grocery list into cart suggestions (PLAN.md Phase 3).
// Free, runs on the phone: each line ("Ponni rice 5 kg", "துவரம் பருப்பு 1 கிலோ") is matched to the
// product whose English or Tamil name fits best. The owner always checks the cart before sending it.
import { brandOf } from "./brands";
import { customVariant, looseBase, parseUnit, withVariant } from "./variants";

// Tamil words typed in English letters -> English product words
const ALIAS = {
  arisi: "rice",
  paruppu: "dal",
  parupu: "dal",
  ennai: "oil",
  ennei: "oil",
  sakkarai: "sugar",
  sarkarai: "sugar",
  uppu: "salt",
  thuvaram: "toor",
  thuvarai: "toor",
  thuvaram_paruppu: "toor",
  ulundhu: "urad",
  ulunthu: "urad",
  ulutham: "urad",
  kadalai: "chana",
  pasi: "moong",
  paasi: "moong",
  ravai: "rava",
  godhumai: "wheat",
  gothumai: "wheat",
  maavu: "flour",
  mavu: "flour",
  puli: "tamarind",
  vellam: "jaggery",
  milagai: "chilli",
  milagu: "pepper",
  manjal: "turmeric",
  kadugu: "mustard",
  seeragam: "cumin",
  jeeragam: "cumin",
  vendhayam: "fenugreek",
  pottukadalai: "pottukadalai",
  nallennai: "gingelly",
  thengai: "coconut",
  kadalai_ennai: "groundnut",
};

const NUM_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5,
  ஒரு: 1, ஒன்று: 1, இரண்டு: 2, ரெண்டு: 2, மூன்று: 3, மூணு: 3, நான்கு: 4, நாலு: 4, ஐந்து: 5, அஞ்சு: 5,
  ஆறு: 6, ஏழு: 7, எட்டு: 8, ஒன்பது: 9, பத்து: 10, அரை: 0.5,
};

// unit word -> { g: grams-per-unit } or { ml } or { pack: true }
const UNITS = [
  [/^(kg|kgs|kilo|kilos|கிலோ|கி\.?கி)$/, { g: 1000 }],
  [/^(g|gm|gms|gram|grams|கிராம்)$/, { g: 1 }],
  [/^(l|ltr|ltrs|litre|litres|liter|liters|லிட்டர்|லி)$/, { ml: 1000 }],
  [/^(ml|மிலி)$/, { ml: 1 }],
  [/^(packet|packets|pkt|pkts|pack|packs|பாக்கெட்|பாக்கெட்டு|pc|pcs|piece|pieces|nos|எண்ணம்)$/, { pack: true }],
];

const clean = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[()[\]{}"'.:!?*#•\-–]/g, " ")
    .replace(/(\d)\s*(kg|g|gm|ml|l|ltr|கிலோ|கிராம்|லிட்டர்)\b/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

const words = (s) =>
  clean(s)
    .split(" ")
    .filter(Boolean)
    .map((w) => ALIAS[w] || w);

/** Same word, allowing Tamil endings ("அரிசியும்") and joined words ("துவரம்பருப்பு"). */
function wordHit(token, ws) {
  if (token.length < 2) return false;
  return ws.some((w) => w === token || (token.length >= 3 && (w.startsWith(token) || w.includes(token))) || (w.length >= 4 && token.startsWith(w)));
}

/** "Ponni rice 5 kg" -> ["ponni rice 5 kg"]; splits on new lines, commas, "and", "மற்றும்". */
export function splitList(text) {
  return String(text || "")
    .split(/[\n,;]+|\s+and\s+|\s+மற்றும்\s+|\s+அப்புறம்\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.replace(/[\d\s.]/g, "").length >= 2);
}

/** Amount in a line: { n, g?, ml?, pack? } (n = number said, default 1). */
export function amountOf(line) {
  const ws = clean(line).split(" ");
  let n = null;
  let unit = null;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    const num = /^\d+(\.\d+)?$/.test(w) ? parseFloat(w) : NUM_WORDS[w];
    if (num != null && n == null) n = num;
    const u = UNITS.find(([re]) => re.test(w));
    if (u && !unit) unit = u[1];
  }
  return { n: n ?? 1, ...(unit || {}) };
}

/** Best product for one line, or null. Prefers more matching words, then shorter names, then loose (no brand). */
export function bestProduct(line, products) {
  const ws = words(line).filter((w) => !/^\d/.test(w) && !NUM_WORDS[w] && !UNITS.some(([re]) => re.test(w)));
  if (!ws.length) return null;
  let best = null;
  for (const p of products) {
    if (p.hidden || p.deleted) continue;
    const tokens = [...new Set([...words(p.name), ...words(p.nameTa)].filter((t) => !/^\d/.test(t) && !UNITS.some(([re]) => re.test(t))))];
    if (!tokens.length) continue;
    const hit = tokens.filter((t) => wordHit(t, ws)).length;
    if (!hit) continue;
    // how much of what was said is explained by this product
    const said = ws.filter((w) => tokens.some((t) => wordHit(t, [w]))).length;
    const score = said * 10 + hit / tokens.length - (brandOf(p) ? 0.05 : 0);
    if (!best || score > best.score) best = { p, score, said };
  }
  return best && best.said >= Math.min(2, ws.length) ? best.p : best && best.said >= 1 && ws.length <= 2 ? best.p : null;
}

/**
 * The whole list -> { found: [{ line, product, qty, label }], missed: [line] }.
 * product is ready for the cart (a weight like 750 g becomes its own size for loose items).
 */
export function matchList(text, products) {
  const found = [];
  const missed = [];
  for (const line of splitList(text)) {
    const p = bestProduct(line, products);
    if (!p) {
      missed.push(line);
      continue;
    }
    const a = amountOf(line);
    const pack = parseUnit(p.unit); // e.g. per kg -> 1000 g, "1 L" -> 1000 ml
    const want = a.g ? a.n * a.g : a.ml ? a.n * a.ml : null; // grams / ml asked for
    let product = p;
    let qty = Math.max(1, Math.round(a.n));
    if (want && pack) {
      const packs = want / pack.amount;
      if (Number.isInteger(packs) && packs >= 1) qty = packs;
      else if (looseBase(p) && customVariant(p, want)) {
        product = withVariant(p, customVariant(p, want));
        qty = 1;
      } else qty = Math.max(1, Math.ceil(packs));
    }
    found.push({ line, product, qty, label: `${qty} × ${product.name}` });
  }
  return { found, missed };
}
