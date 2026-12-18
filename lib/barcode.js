// Barcode scanning for shop billing - free, in the browser:
//  - Camera: the browser's built-in BarcodeDetector (Chrome / Edge on Android), or else the free
//    ZXing reader (iPhone Safari and every other browser with a camera; loaded only when scanning).
//  - A barcode scanner gun (USB / Bluetooth) works everywhere: it "types" the number + Enter
//    into the search box, and the billing screen adds the matching product.
import { Platform } from "react-native";

export const cameraScanSupported = () => Platform.OS === "web" && typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** A reader with detect(video) -> [{ rawValue }]: the built-in BarcodeDetector, or ZXing. */
async function makeDetector() {
  if ("BarcodeDetector" in window) {
    try {
      return new window.BarcodeDetector({ formats: FORMATS });
    } catch {
      try {
        return new window.BarcodeDetector();
      } catch {}
    }
  }
  const { BrowserMultiFormatReader } = await import("@zxing/browser");
  const reader = new BrowserMultiFormatReader();
  const canvas = document.createElement("canvas");
  return {
    detect: async (video) => {
      if (!video.videoWidth) return [];
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      try {
        return [{ rawValue: reader.decodeFromCanvas(canvas).getText() }];
      } catch {
        return []; // no barcode in this frame
      }
    },
  };
}

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];

/**
 * Opens a full-screen camera view and resolves with the first barcode read (or null if closed).
 * labels: { title, close } for the user's language.
 */
export function scanBarcode(labels = {}) {
  return new Promise((resolve, reject) => {
    if (!cameraScanSupported()) return reject(new Error("NOT_SUPPORTED"));
    let stream = null;
    let stopped = false;
    let detector = null;
    const wrap = document.createElement("div");
    wrap.setAttribute("id", "kv-scanner");
    Object.assign(wrap.style, { position: "fixed", inset: "0", background: "rgba(0,0,0,0.92)", zIndex: "99999", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px" });
    const title = document.createElement("div");
    title.textContent = labels.title || "Point the camera at the barcode";
    Object.assign(title.style, { color: "#fff", font: "600 16px system-ui", textAlign: "center", padding: "0 16px" });
    const video = document.createElement("video");
    video.setAttribute("playsinline", "true");
    video.muted = true;
    Object.assign(video.style, { width: "min(92vw, 520px)", maxHeight: "60vh", borderRadius: "12px", background: "#000", outline: "3px solid #F07A1A" });
    const close = document.createElement("button");
    close.textContent = labels.close || "Close";
    Object.assign(close.style, { padding: "12px 28px", borderRadius: "10px", border: "0", background: "#fff", font: "700 16px system-ui" });
    wrap.append(title, video, close);
    document.body.appendChild(wrap);

    const finish = (value) => {
      if (stopped) return;
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
      wrap.remove();
      resolve(value);
    };
    close.onclick = () => finish(null);

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        stream = s;
        if (stopped) return finish(null);
        detector = await makeDetector();
        video.srcObject = s;
        await video.play().catch(() => {});
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(video);
            if (codes.length && codes[0].rawValue) {
              if (navigator.vibrate) navigator.vibrate(80);
              return finish(String(codes[0].rawValue).trim());
            }
          } catch {}
          setTimeout(tick, 200);
        };
        tick();
      })
      .catch((e) => {
        stopped = true;
        wrap.remove();
        reject(e);
      });
  });
}
