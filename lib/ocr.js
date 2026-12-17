// Reads the text in a list photo (PLAN.md Phase 3) with Tesseract.js - free, open source, runs in the
// browser. Loaded only when the owner taps "Read the photo" (first time downloads Tamil + English data).
// Handwriting is hard for it: the owner always checks the text and the cart.
export async function readPhotoText(dataUri, onProgress) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["tam", "eng"], 1, {
    logger: (m) => m.status === "recognizing text" && onProgress?.(Math.round((m.progress || 0) * 100)),
  });
  try {
    const { data } = await worker.recognize(dataUri);
    return String(data?.text || "").trim();
  } finally {
    await worker.terminate();
  }
}
