// Code 128 barcodes drawn as SVG - no package needed. Used for product labels (shop -> Labels):
// every scanner gun and the camera scan in Counter billing reads Code 128.
// Code set B (letters, numbers, signs); long digit-only codes use set C (shorter barcode).

// bar / space widths of each of the 107 symbols (0-102 data, 103-105 start A/B/C, 106 stop)
const P = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
  "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 " +
  "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
  "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112"
).split(" ");

/** Symbol values for the text (with start, check and stop). Only printable ASCII is kept. */
export function code128Values(text) {
  const s = String(text || "").replace(/[^\x20-\x7e]/g, "");
  if (!s) return [];
  const digitsC = /^\d+$/.test(s) && s.length >= 4 && s.length % 2 === 0;
  const vals = digitsC ? [105] : [104];
  if (digitsC) for (let i = 0; i < s.length; i += 2) vals.push(Number(s.slice(i, i + 2)));
  else for (const ch of s) vals.push(ch.charCodeAt(0) - 32);
  let sum = vals[0];
  for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
  vals.push(sum % 103, 106);
  return vals;
}

/** "w1w2w3..." module widths, bar first. */
export const code128Widths = (text) => code128Values(text).map((v) => P[v]).join("");

/** An SVG barcode (with quiet zones) for the text, height in px; "" when nothing to draw. */
export function code128Svg(text, { height = 40, module = 1.4 } = {}) {
  const w = code128Widths(text);
  if (!w) return "";
  let x = 10 * module;
  let bar = true;
  const rects = [];
  for (const c of w) {
    const width = Number(c) * module;
    if (bar) rects.push(`<rect x="${x.toFixed(2)}" y="0" width="${width.toFixed(2)}" height="${height}"/>`);
    x += width;
    bar = !bar;
  }
  const total = x + 10 * module;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total.toFixed(1)}" height="${height}" viewBox="0 0 ${total.toFixed(2)} ${height}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects.join("")}</g></svg>`;
}
