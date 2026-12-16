// Product photos uploaded by the admin (Admin -> Products -> tap a product -> 📷 Upload photo).
// Each photo is resized to max 600px, compressed to JPEG and stored in Firestore
// productImages/<productId> as { data: "data:image/jpeg;base64,..." } (anyone can read,
// only the admin can write - see firestore.rules). The product record gets imageV (a version
// stamp) so the website knows to load it. Uploaded photos win over the built-in photos.
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { photoFor } from "./catalog";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "./session";

const cache = new Map(); // `${id}:${v}` -> data URI (or null while missing)
const pending = new Map();

async function loadImage(id, v, collection = "productImages") {
  const key = `${collection}/${id}:${v}`;
  if (cache.has(key)) return cache.get(key);
  if (!pending.has(key)) {
    pending.set(
      key,
      fetch(`${BASE_URL}/${collection}/${encodeURIComponent(id)}?key=${FIREBASE_API_KEY}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((doc) => {
          const data = doc?.fields?.data?.stringValue || null;
          cache.set(key, data);
          return data;
        })
        .catch(() => null)
        .finally(() => pending.delete(key)),
    );
  }
  return pending.get(key);
}

/**
 * Photo to show for a product: the uploaded photo if any (the admin's, or a partner shop's own photo
 * in shops/<shopId>/images), else the built-in photo, else null.
 */
export function useProductPhoto(product) {
  const id = product?.photoId || product?.id;
  const collection = product?.photoPath || "productImages";
  const v = product?.imageV;
  const key = `${collection}/${id}:${v}`;
  const [data, setData] = useState(v ? cache.get(key) ?? null : null);
  useEffect(() => {
    let alive = true;
    if (id && v) {
      loadImage(id, v, collection).then((d) => alive && setData(d));
    } else setData(null);
    return () => {
      alive = false;
    };
  }, [id, v, key, collection]);
  if (data) return { uri: data };
  return photoFor(product);
}

// ---------- combo pictures (Admin -> Combos -> 📷), stored in comboImages/<combo key> ----------

/** Firestore id used for a combo's picture. */
export const comboImageKey = (combo) => (combo.builtin ? combo.id : (combo.path || "").split("/").pop() || combo.id);

/** The admin's uploaded picture for a combo ({ uri }), or null (then the automatic gift-pack picture is shown). */
export function useComboPhoto(combo) {
  const id = combo ? comboImageKey(combo) : "";
  const v = combo?.imageV;
  const key = `comboImages/${id}:${v}`;
  const [data, setData] = useState(v ? cache.get(key) ?? null : null);
  useEffect(() => {
    let alive = true;
    if (id && v) loadImage(id, v, "comboImages").then((d) => alive && setData(d));
    else setData(null);
    return () => {
      alive = false;
    };
  }, [id, v, key]);
  return data ? { uri: data } : null;
}

/** Admin / combo staff: saves (dataUri) or deletes (null) a combo's picture. */
export async function saveComboImage(key, dataUri) {
  const url = `${BASE_URL}/comboImages/${encodeURIComponent(key)}?key=${FIREBASE_API_KEY}`;
  if (!dataUri) {
    await authFetch(url, { method: "DELETE" });
    return;
  }
  if (dataUri.length > 900000) throw new Error("Picture is too big even after resizing. Please choose a smaller picture.");
  const res = await authFetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { data: { stringValue: dataUri }, updatedAt: { stringValue: new Date().toISOString() } } }),
  });
  if (!res.ok) throw new Error(`Could not save the picture (${res.status}).`);
}

/** Web only: lets the admin choose a photo file; returns a resized JPEG data URI (or null if cancelled). */
export function pickPhotoWeb(maxSize = 600, quality = 0.8, square = true) {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return Promise.reject(new Error("Photo upload works in the website admin (open the admin page in a browser)."));
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read the file."));
      reader.onload = () => {
        const img = new window.Image();
        img.onerror = () => reject(new Error("That file is not a picture."));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          // square white canvas so every product photo has the same shape
          const cw = square ? Math.max(w, h) : w;
          const ch = square ? Math.max(w, h) : h;
          const canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

/** docPath of the product's admin record ("adminProducts/..."), creating a base_<id> record for built-in products. */
function productDoc(product) {
  if (product.path || product.adminPath) {
    const p = product.path || product.adminPath;
    return { docPath: p.split("/documents/")[1] || p, isNew: false };
  }
  return { docPath: `adminProducts/base_${product.id}`, isNew: true };
}

/** Admin only: saves an uploaded photo for a product. */
export async function saveProductPhoto(product, dataUri) {
  if (dataUri.length > 900000) throw new Error("Photo is too big even after resizing. Please choose a smaller picture.");
  const res = await authFetch(`${BASE_URL}/productImages/${encodeURIComponent(product.id)}?key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { data: { stringValue: dataUri }, updatedAt: { stringValue: new Date().toISOString() } } }),
  });
  if (!res.ok) throw new Error(`Could not save the photo (${res.status}). Make sure you are logged in as admin.`);
  await setImageVersion(product, String(Date.now()));
}

/** Admin only: removes the uploaded photo (the built-in photo or emoji shows again). */
export async function removeProductPhoto(product) {
  await authFetch(`${BASE_URL}/productImages/${encodeURIComponent(product.id)}?key=${FIREBASE_API_KEY}`, { method: "DELETE" });
  await setImageVersion(product, "");
}

async function setImageVersion(product, v) {
  const { docPath, isNew } = productDoc(product);
  const fields = { imageV: { stringValue: v }, name: { stringValue: product.name } };
  if (isNew) fields.baseId = { stringValue: product.id };
  const mask = Object.keys(fields).map((f) => `updateMask.fieldPaths=${f}`).join("&");
  const res = await authFetch(`${BASE_URL}/${docPath}?${mask}&key=${FIREBASE_API_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`Could not update the product (${res.status}).`);
}
