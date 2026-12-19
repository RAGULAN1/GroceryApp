// Tamil name made automatically from an English name (Admin -> Master), so nobody has to type Tamil.
//  1. Names the site already knows (Master starter list, products, categories, brands) -> their Tamil.
//  2. Quantities ("Pack of 3", "1 piece") -> built-in words.
//  3. Brands -> Tamil spelling by sound (free Google transliteration, no key), e.g. Himalaya -> ஹிமாலய.
//  4. Anything else -> free MyMemory translation (no key, about 5000 letters a day).
// The result is only a suggestion; the admin can change it before saving.
import { BRAND_TA, SEED, sizeTa } from "./masterSeed";
import { CATEGORIES, PRODUCTS_DATA } from "./products";

const TAMIL = /[\u0B80-\u0BFF]/;
const key = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
let dict = null;

function known() {
  if (dict) return dict;
  dict = new Map();
  const add = (en, ta) => en && ta && TAMIL.test(ta) && !dict.has(key(en)) && dict.set(key(en), ta);
  CATEGORIES.forEach((c) => add(c.name, c.ta));
  Object.entries(BRAND_TA).forEach(([en, ta]) => add(en, ta));
  Object.values(SEED).forEach((c) =>
    c.types.forEach(([type, typeTa, products]) => {
      add(type, typeTa);
      products.forEach(([en, ta]) => add(en, ta));
    }),
  );
  PRODUCTS_DATA.forEach((p) => add(p.name, p.nameTa));
  return dict;
}

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } finally {
    clearTimeout(timer);
  }
}

/** Tamil spelling by sound: "Gold Winner" -> "கோல்ட் வின்னர்" (roughly). */
async function bySound(text) {
  const j = await getJson(`https://inputtools.google.com/request?text=${encodeURIComponent(text)}&itc=ta-t-i0-und&num=1`);
  if (!j || j[0] !== "SUCCESS") return "";
  return (j[1] || []).map((w) => w?.[1]?.[0] || w?.[0] || "").join(" ").trim();
}

/** Tamil meaning: "Baby Soap" -> "குழந்தைகளுக்கான சோப்பு". */
async function byMeaning(text) {
  const j = await getJson(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|ta`);
  return j?.responseStatus === 200 ? String(j.responseData?.translatedText || "").trim() : "";
}

/**
 * Suggested Tamil for an English name. kind: "category" | "type" | "product" | "brand" | "size".
 * mine: [{ name, nameTa }] already saved in Master (the admin's own corrections win).
 * Returns "" when nothing could be found (no internet, daily limit).
 */
export async function autoTamil(name, kind, mine = []) {
  const text = String(name || "").trim();
  if (!text) return "";
  if (TAMIL.test(text)) return text;
  const own = mine.find((e) => key(e.name) === key(text) && TAMIL.test(e.nameTa || ""));
  if (own) return own.nameTa;
  const hit = known().get(key(text));
  if (hit) return hit;
  if (kind === "size") return sizeTa(text);
  try {
    const out = kind === "brand" ? await bySound(text) : await byMeaning(text);
    return TAMIL.test(out) ? out : "";
  } catch {
    return "";
  }
}
