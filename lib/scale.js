// Read the weight from a digital scale on a USB / serial cable (PLAN.md Phase 3).
// Free: the browser's Web Serial (Chrome / Edge on a computer). The first time, Chrome asks which
// device is the scale; after that it is remembered. Typing the weight always works too.
// Most shop scales send lines like "ST,GS,+0.750kg" or "  750 g" - the last number on a line is used.

let port = null;
const BAUD_KEY = "kv_scale_baud"; // 9600 for most scales; change in the browser if a scale needs 2400 / 4800

export const scaleSupported = () => typeof navigator !== "undefined" && !!navigator.serial;

/** "ST,GS,+0.750kg" -> 750 (grams); "1.25 kg" -> 1250; "750 g" -> 750; "0.750" -> 750. null if no number. */
export function parseWeight(line) {
  const all = [...String(line || "").matchAll(/([+-]?\d+(?:\.\d+)?)\s*(kg|g|lb)?/gi)];
  const m = all.reverse().find((x) => Number(x[1]) > 0);
  if (!m) return null;
  const n = Math.abs(Number(m[1]));
  const unit = (m[2] || "").toLowerCase();
  if (unit === "g") return Math.round(n);
  if (unit === "kg" || m[1].includes(".")) return Math.round(n * 1000); // "0.750" = kg
  return Math.round(n); // whole number without a unit = grams
}

async function openPort() {
  if (!port) {
    const known = await navigator.serial.getPorts();
    port = known[0] || (await navigator.serial.requestPort());
  }
  if (!port.readable) {
    let baud = 9600;
    try {
      baud = Number(localStorage.getItem(BAUD_KEY)) || 9600;
    } catch {
      // ignore
    }
    await port.open({ baudRate: baud });
  }
  return port;
}

/** Waits up to 4 seconds for a weight from the scale. Returns grams (or ml), or throws with a simple message. */
export async function readScaleGrams() {
  if (!scaleSupported()) throw new Error("Use Chrome or Edge on a computer to connect a USB scale.");
  const p = await openPort();
  const reader = p.readable.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let asked = false;
  const end = Date.now() + 4000;
  let pending = reader.read(); // one read at a time; a slow scale keeps it waiting
  try {
    while (Date.now() < end) {
      const chunk = await Promise.race([pending, new Promise((res) => setTimeout(() => res({ wait: true }), 1200))]);
      if (chunk.wait) {
        // some scales send only when asked: "W" is the usual command
        if (!asked && p.writable) {
          asked = true;
          const w = p.writable.getWriter();
          await w.write(new TextEncoder().encode("W\r\n")).catch(() => {});
          w.releaseLock();
        }
        continue;
      }
      if (chunk.done) break;
      pending = reader.read();
      buf += dec.decode(chunk.value, { stream: true });
      const lines = buf.split(/[\r\n]+/);
      buf = lines.pop();
      const weights = lines.map(parseWeight).filter((g) => g != null);
      if (weights.length) return weights[weights.length - 1];
    }
  } finally {
    pending?.catch?.(() => {});
    reader.releaseLock();
  }
  const last = parseWeight(buf);
  if (last != null) return last;
  throw new Error("No weight from the scale. Put the item on the scale and try again, or type the weight.");
}
