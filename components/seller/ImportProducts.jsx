import { useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { exportCsv } from "../../lib/exportReport";
import { useCategories } from "../../lib/masters";
import { parsePrice } from "../../lib/price";
import { nextCode } from "../../lib/productCodes";
import { saveListing } from "../../lib/shops";

const MAX_ROWS = 500;
export const SAMPLE_HEAD = ["Name", "Tamil name", "Unit", "Price", "MRP", "Stock", "Barcode", "Category", "GST %", "HSN"];
const SAMPLE_ROWS = [
  ["Ponni Rice", "பொன்னி அரிசி", "1 kg", "62", "70", "50", "", "Grains", "5", "1006"],
  ["Sunflower Oil", "சூரியகாந்தி எண்ணெய்", "1 L", "155", "180", "24", "8901234567890", "Oils", "5", "1512"],
];
// header words -> our field (lower case, letters only)
const HEAD = {
  name: "name", product: "name", productname: "name", item: "name", itemname: "name",
  tamilname: "nameTa", tamil: "nameTa", nametamil: "nameTa",
  unit: "unit", size: "unit", pack: "unit", packsize: "unit",
  price: "price", sellingprice: "price", rate: "price", sp: "price",
  mrp: "mrp", stock: "stockQty", qty: "stockQty", quantity: "stockQty",
  barcode: "barcode", ean: "barcode", category: "category",
  gst: "gstRate", gstrate: "gstRate", hsn: "hsn", hsncode: "hsn",
};

/** CSV / tab text -> rows of cells (quotes, commas inside quotes, CRLF). Comma, semicolon or tab, whichever the header uses. */
export function parseTable(text) {
  const src = String(text || "").replace(/^\uFEFF/, "");
  const first = src.split(/\r?\n/)[0] || "";
  const sep = ["\t", ";", ","].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = "", q = false;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  if (cell !== "" || row.length) endRow();
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

/**
 * Rows -> what will happen to each: { status: "new" | "update" | "same" | "error", item, msg }.
 * Same name + unit as a product the shop has = update its price / MRP / stock / barcode / GST (only the cells filled in).
 */
export function planImport(rows, list, cats, { defaultCat = "", canAdd = true, canEdit = true } = {}) {
  if (rows.length < 2) return { error: "The file needs a header row and at least one product.", rows: [] };
  const fields = rows[0].map((h) => HEAD[h.toLowerCase().replace(/[^a-z]/g, "")] || "");
  if (!fields.includes("name") || !fields.includes("price")) return { error: "The first row must have the column names - at least Name and Price.", rows: [] };
  const key = (name, unit) => `${String(name).trim().toLowerCase()}|${String(unit || "").trim().toLowerCase()}`;
  const have = new Map(list.map((x) => [key(x.name, x.unit), x]));
  const catOf = (v) => {
    const s = String(v || "").trim().toLowerCase();
    if (!s) return defaultCat;
    const c = cats.find((x) => x.name.toLowerCase() === s || String(x.ta || "").toLowerCase() === s);
    if (c) return c.name;
    // a short name, e.g. "Dal" -> "Dal & Pulses", "Oil" -> "Oils" (only when just one category fits)
    const near = cats.filter((x) => {
      const n = x.name.toLowerCase();
      return n.startsWith(s) || n.split(/[^a-z]+/).some((w) => w && (w === s || w === `${s}s` || `${w}s` === s));
    });
    return near.length === 1 ? near[0].name : "";
  };
  const seen = new Set();
  const out = rows.slice(1, MAX_ROWS + 1).map((r, i) => {
    const v = {};
    fields.forEach((f, j) => {
      if (f) v[f] = r[j] ?? "";
    });
    const line = i + 2;
    const name = String(v.name || "").trim();
    if (name.length < 2) return { line, status: "error", msg: "Name missing", item: v };
    const k = key(name, v.unit);
    if (seen.has(k)) return { line, status: "error", msg: "Same name + unit twice in the file", item: v };
    seen.add(k);
    const price = parsePrice(v.price);
    const old = have.get(k);
    if (!(price > 0) && !old) return { line, status: "error", msg: "Price missing", item: v };
    if (v.stockQty && !(Number(v.stockQty) >= 0)) return { line, status: "error", msg: "Stock must be a number", item: v };
    if (v.gstRate && !["0", "5", "18", "40"].includes(String(Number(String(v.gstRate).replace("%", ""))))) return { line, status: "error", msg: "GST must be 0, 5, 18 or 40", item: v };
    const gst = v.gstRate ? String(Number(String(v.gstRate).replace("%", ""))) : "";
    if (old) {
      if (!canEdit) return { line, status: "error", msg: "Already in My products (changing needs the Edit tick)", item: v };
      const next = { ...old };
      if (price > 0) next.price = String(price);
      if (v.mrp) next.mrp = String(parsePrice(v.mrp) || "");
      if (v.stockQty !== undefined && v.stockQty !== "") next.stockQty = String(Number(v.stockQty));
      if (v.barcode) next.barcode = v.barcode;
      if (v.nameTa) next.nameTa = v.nameTa;
      if (gst) next.gstRate = gst;
      if (v.hsn) next.hsn = v.hsn;
      const same = ["price", "mrp", "stockQty", "barcode", "nameTa", "gstRate", "hsn"].every((f) => String(next[f] ?? "") === String(old[f] ?? ""));
      // a stock number in the file is always saved; without one the count is left alone
      const before = v.stockQty !== undefined && v.stockQty !== "" ? { ...old, stockQty: "" } : old;
      return { line, status: same ? "same" : "update", item: next, old, before };
    }
    if (!canAdd) return { line, status: "error", msg: "New product (adding needs the Add tick)", item: v };
    const category = catOf(v.category);
    if (!category) return { line, status: "error", msg: v.category ? "Unknown category" : "Category missing", item: v };
    return {
      line,
      status: "new",
      item: { productId: "", name, nameTa: v.nameTa || "", unit: v.unit || "", price: String(price), mrp: v.mrp ? String(parsePrice(v.mrp) || "") : "", stockQty: v.stockQty ?? "", barcode: v.barcode || "", category, emoji: "🛒", gstRate: gst, hsn: v.hsn || "", inStock: true, active: true },
    };
  });
  return { rows: out, more: rows.length - 1 > MAX_ROWS };
}

/** Shop screen -> My products -> ⬆️ From Excel: add / update many products from a CSV file (or pasted from Excel). */
export default function ImportProducts({ shop, list, canAdd, canEdit, onDone }) {
  const { t } = useLang();
  const cats = useCategories(shop.shopType || undefined);
  const [text, setText] = useState("");
  const [defaultCat, setDefaultCat] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const plan = useMemo(() => (text.trim() ? planImport(parseTable(text), list, cats, { defaultCat, canAdd, canEdit }) : null), [text, list, cats, defaultCat, canAdd, canEdit]);
  const count = (s) => (plan?.rows || []).filter((r) => r.status === s).length;

  const pickFile = () => {
    if (Platform.OS !== "web") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv,.txt,text/plain";
    input.style.display = "none";
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) return showAlert(t("File too big"), t("Please use a file smaller than 2 MB."));
      setText(await f.text());
    };
    document.body.appendChild(input);
    input.click();
  };

  const save = async () => {
    const todo = (plan?.rows || []).filter((r) => r.status === "new" || r.status === "update");
    if (!todo.length) return;
    setBusy(true);
    let done = 0;
    const all = [...list];
    try {
      for (const r of todo) {
        const item = r.status === "new" ? { ...r.item, id: `own_${Date.now()}_${done}`, code: nextCode(all, r.item.category), createdAt: new Date().toISOString() } : r.item;
        const saved = await saveListing(shop.id, item, r.before);
        const i = all.findIndex((x) => x.id === saved.id);
        if (i >= 0) all[i] = saved;
        else all.push(saved);
        done++;
        setProgress(`${done} / ${todo.length}`);
      }
      showAlert(t("Saved"), t("{n} products saved.", { n: done }));
      setText("");
    } catch (e) {
      showAlert(t("Could not save"), `${done} / ${todo.length} · ${t(e.message)}`);
    } finally {
      setBusy(false);
      setProgress("");
      onDone(all);
    }
  };

  return (
    <View style={[styles.card, { gap: 8 }]} nativeID="import-box">
      <Text style={styles.h2}>⬆️ {t("Products from Excel")}</Text>
      <Text style={styles.hint}>{t("In Excel: one product per row, with these column names in the first row. Save as \"CSV UTF-8\" (so Tamil names stay right), then choose the file. Or copy the rows in Excel and paste them below.")}</Text>
      <Text style={styles.cols}>{SAMPLE_HEAD.join(" · ")}</Text>
      <Text style={styles.hint}>{t("Only Name and Price are needed. A product with the same name and unit as one you have gets its price, stock and other filled cells changed.")}</Text>
      <View style={styles.chips}>
        <Pressable nativeID="imp-sample" onPress={() => exportCsv("products sample", SAMPLE_HEAD, cats.some((c) => c.name === "Grains") ? SAMPLE_ROWS : [["Item 1", "", "1 piece", "50", "", "", "", cats[0]?.name || "", "", ""]]).catch(() => {})} style={styles.btn}>
          <Text style={styles.btnText}>⬇️ {t("Sample file")}</Text>
        </Pressable>
        <Pressable nativeID="imp-file" onPress={pickFile} style={[styles.btn, styles.btnSolid]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>📂 {t("Choose file")}</Text>
        </Pressable>
      </View>
      <TextInput nativeID="imp-paste" value={text} onChangeText={setText} multiline placeholder={t("Or paste the rows from Excel here (with the column names row)")} placeholderTextColor="#9AA096" style={[styles.input, { minHeight: 80, textAlignVertical: "top", fontFamily: Platform.OS === "web" ? "monospace" : undefined, fontSize: 12 }]} />
      <Text style={styles.label}>{t("Category for rows without one")}</Text>
      <View style={styles.chips}>
        {cats.slice(0, 40).map((c) => (
          <Pressable key={c.name} nativeID={`imp-cat-${c.name.replace(/[^A-Za-z]/g, "")}`} onPress={() => setDefaultCat(defaultCat === c.name ? "" : c.name)} style={[styles.chipSm, defaultCat === c.name && styles.chipOn]}>
            <Text style={[styles.chipSmText, defaultCat === c.name && { color: "#fff" }]}>{c.emoji} {t(c.name)}</Text>
          </Pressable>
        ))}
      </View>
      {plan?.error ? <Text style={styles.error} nativeID="imp-error">{t(plan.error)}</Text> : null}
      {plan && !plan.error ? (
        <View style={{ gap: 6 }} nativeID="imp-plan">
          <Text style={styles.sum} nativeID="imp-sum">
            🆕 {t("New")}: {count("new")} · ✏️ {t("Change")}: {count("update")} · ✓ {t("No change")}: {count("same")} · ⚠️ {t("Problems")}: {count("error")}
          </Text>
          {plan.more ? <Text style={styles.error}>{t("Only the first {n} rows are used. Upload the rest in a second file.", { n: MAX_ROWS })}</Text> : null}
          {plan.rows.slice(0, 200).map((r) => (
            <Text key={r.line} nativeID={`imp-row-${r.line}`} style={[styles.rowText, r.status === "error" && { color: COLORS.danger }]}>
              {r.line}. {r.status === "new" ? "🆕" : r.status === "update" ? "✏️" : r.status === "same" ? "✓" : "⚠️"} {r.item.name || "-"} {r.item.unit || ""}
              {r.status === "error" ? ` - ${t(r.msg)}${r.msg === "Unknown category" ? ` "${r.item.category}"` : ""}` : r.status === "update" ? ` - ₹${r.old.price} → ₹${r.item.price}` : r.status === "new" ? ` - ₹${r.item.price} · ${t(r.item.category)}` : ""}
            </Text>
          ))}
          <Pressable nativeID="imp-save" disabled={busy || !(count("new") + count("update"))} onPress={save} style={[styles.btn, styles.btnSolid, { alignSelf: "flex-start" }, (busy || !(count("new") + count("update"))) && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]}>💾 {t("Save {n} products", { n: count("new") + count("update") })}</Text>}
          </Pressable>
          {progress ? <Text style={styles.hint}>{progress}</Text> : null}
          {count("error") ? <Text style={styles.hint}>{t("Rows with a problem are skipped. Fix them in Excel and upload again.")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  hint: { color: COLORS.muted, fontSize: 13 },
  cols: { fontWeight: "800", color: COLORS.terracotta, fontSize: 13 },
  label: { fontWeight: "800", color: COLORS.text },
  sum: { fontWeight: "900", color: COLORS.text },
  error: { color: COLORS.danger, fontWeight: "700" },
  rowText: { color: COLORS.text, fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  chipSm: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  chipSmText: { fontWeight: "700", color: COLORS.text, fontSize: 12 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, minWidth: 0 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
});
