import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { refreshCatalog } from "../../lib/catalog";
import { useCategories } from "../../lib/masters";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "../../lib/session";
import { brandOf } from "../../lib/brands";
import { parseVariants, suggestedVariants } from "../../lib/variants";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;

const needsCheck = (p) => !!p.samplePrice && p.source === "builtin";
const num = (v) => String(v ?? "").replace(/[^\d.]/g, "");

/**
 * Admin -> Prices: edit price, MRP, pack size, stock and "selling / not selling" for every product
 * on one screen, then save all changes together.
 * products: the admin catalogue (mergeCatalog(..., { includeHidden: true })) with source/adminPath.
 */
export default function PriceEditor({ products, onSaved, readOnly = false }) {
  const CATEGORIES = useCategories(); // built-in + new ones from Admin -> Master
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [onlyCheck, setOnlyCheck] = useState(true);
  const [edits, setEdits] = useState({}); // id -> { price, mrp, unit, stock, hidden, confirmed }
  const [saving, setSaving] = useState(false);
  const [show, setShow] = useState("all"); // all | selling | notSelling | low | out

  const toCheck = products.filter(needsCheck).length;
  const changedIds = Object.keys(edits);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === "All" || p.category === category) &&
        (!onlyCheck || needsCheck(p) || edits[p.id]) &&
        (show === "all" ||
          (show === "selling" && !p.hidden) ||
          (show === "notSelling" && p.hidden) ||
          (show === "low" && (p.stock ?? 100) > 0 && (p.stock ?? 100) <= 10) ||
          (show === "out" && (p.stock ?? 100) <= 0) ||
          edits[p.id]) &&
        (!q || p.name.toLowerCase().includes(q) || (p.nameTa || "").includes(query.trim())),
    );
    // edits only matters for keeping just-edited rows visible under "Only to check"
  }, [products, category, onlyCheck, query, edits, show]);

  const value = (p, key) => {
    const e = edits[p.id];
    if (e && e[key] !== undefined) return e[key];
    if (key === "stock") return String(p.stock ?? 100);
    if (key === "hidden") return !!p.hidden;
    return p[key] ?? "";
  };

  const change = (p, key, v) =>
    setEdits((all) => ({ ...all, [p.id]: { ...all[p.id], [key]: v } }));

  const confirm = (p) => change(p, "confirmed", true);

  const save = async () => {
    const rows = changedIds.map((id) => ({ p: products.find((x) => x.id === id), e: edits[id] })).filter((r) => r.p);
    const bad = rows.find(({ p, e }) => !(Number(num(e.price ?? p.price)) > 0));
    if (bad) {
      showAlert("Check price", `"${bad.p.name}" needs a price above 0.`);
      return;
    }
    const badSize = rows.find(({ e }) => Array.isArray(e.variants) && e.variants.some((v) => !String(v.label || "").trim() || !(Number(num(v.price)) > 0)));
    if (badSize) {
      showAlert("Check pack sizes", `"${badSize.p.name}": every pack size needs a size (like 250g) and a price above 0.`);
      return;
    }
    setSaving(true);
    try {
      const writes = rows.map(({ p, e }) => {
        const price = num(e.price ?? p.price);
        const mrp = num(e.mrp ?? p.mrp ?? "");
        const fields = {
          name: { stringValue: p.name },
          nameTa: { stringValue: p.nameTa || "" },
          category: { stringValue: p.category || "" },
          emoji: { stringValue: p.emoji || "🛒" },
          unit: { stringValue: String(e.unit ?? p.unit ?? "") },
          price: { stringValue: price },
          mrp: { stringValue: Number(mrp) > Number(price) ? mrp : "" },
          hidden: { booleanValue: !!(e.hidden ?? p.hidden) },
        };
        // the stock only when it was changed here (or for a first record), so an order accepted meanwhile still counts
        if (e.stock !== undefined || !p.adminPath) fields.stock = { integerValue: String(Math.max(0, parseInt(e.stock ?? p.stock ?? 100, 10) || 0)) };
        // Pack sizes: "" = automatic, "[]" = no sizes, otherwise the admin's own list.
        if (e.variants !== undefined) {
          fields.variants = {
            stringValue: e.variants === "auto" ? "" : e.variants === "none" ? "[]" : JSON.stringify(parseVariants(e.variants)),
          };
        }
        // Built-in product never edited before -> fixed document id, linked with baseId
        let name = p.adminPath;
        if (!name) {
          name = `${DOC_ROOT}/adminProducts/base_${p.id}`;
          fields.baseId = { stringValue: p.id };
        }
        return { update: { name, fields }, updateMask: { fieldPaths: Object.keys(fields) } };
      });

      for (let i = 0; i < writes.length; i += 200) {
        const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ writes: writes.slice(i, i + 200) }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.error?.message || `Save failed (${res.status})`);
        }
      }
      setEdits({});
      await onSaved?.();
      refreshCatalog();
      showAlert("Saved ✓", `${writes.length} product(s) updated on the website.`);
    } catch (e) {
      showAlert("Could not save", `${e.message}\n\nMake sure you are logged in as the admin.`);
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item: p }) => {
    const e = edits[p.id];
    const hidden = value(p, "hidden");
    const flagged = needsCheck(p) && !e;
    return (
      <View style={[styles.row, hidden && styles.rowHidden, e && styles.rowEdited]}>
        <View style={styles.rowHead}>
          <Text style={styles.emoji}>{p.emoji || "🛒"}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={2}>
              {p.name}
            </Text>
            {p.nameTa ? (
              <Text style={styles.nameTa} numberOfLines={1}>
                {p.nameTa}
              </Text>
            ) : null}
            {flagged ? <Text style={styles.flag}>⚠ Approximate price - please check</Text> : null}
            {e ? <Text style={styles.editedTag}>● Changed - not saved yet</Text> : null}
          </View>
          <View style={styles.sellBox}>
            <Text style={styles.sellLabel}>{hidden ? "Not selling" : "Selling"}</Text>
            <Switch
              value={!hidden}
              onValueChange={(on) => change(p, "hidden", !on)}
              disabled={readOnly}
              trackColor={{ true: "#7FB27F" }}
              thumbColor={!hidden ? GREEN : "#ccc"}
            />
          </View>
        </View>
        {!hidden && (
          <View style={styles.fields}>
            <Box label="Price ₹" value={value(p, "price")} onChange={(v) => change(p, "price", num(v))} numeric strong readOnly={readOnly} />
            <Box label="MRP ₹ (optional)" value={value(p, "mrp")} onChange={(v) => change(p, "mrp", num(v))} numeric readOnly={readOnly} />
            <Box label="Pack size" value={value(p, "unit")} onChange={(v) => change(p, "unit", v)} wide readOnly={readOnly} />
            <Box label="Stock" value={value(p, "stock")} onChange={(v) => change(p, "stock", num(v))} numeric readOnly={readOnly} />
            {flagged && !readOnly ? (
              <Pressable style={styles.okBtn} onPress={() => confirm(p)}>
                <Text style={styles.okText}>✓ Price OK</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        {!hidden && (
          <PackSizes
            product={{ ...p, price: value(p, "price"), mrp: value(p, "mrp"), unit: value(p, "unit") }}
            edit={e?.variants}
            onChange={(v) => change(p, "variants", v)}
            readOnly={readOnly}
          />
        )}
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.title}>💰 Prices & Stock</Text>
      <Text style={styles.sub}>
        {toCheck > 0 ? `${toCheck} product(s) still have approximate prices. ` : "All prices are confirmed. "}
        {readOnly ? "👁 View only - you can see prices and stock but not change them." : "Edit any box, switch off products you don't sell, then press Save."}
      </Text>

      <TextInput style={styles.search} placeholder="Search product (English or தமிழ்)" placeholderTextColor="#999" value={query} onChangeText={setQuery} />

      <View style={styles.filterRow}>
        <Pressable style={[styles.toggle, onlyCheck && styles.toggleOn]} onPress={() => setOnlyCheck(!onlyCheck)}>
          <Text style={[styles.toggleText, onlyCheck && { color: "#fff" }]}>{onlyCheck ? "⚠ Showing: to check" : "Showing: all products"}</Text>
        </Pressable>
        <Text style={styles.count}>{list.length} shown</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={styles.chips}>
        {[["all", "All"], ["selling", "● Selling"], ["notSelling", "○ Not selling"], ["low", "Low stock"], ["out", "Out of stock"]].map(([k, l]) => (
          <Pressable key={k} style={[styles.chip, show === k && styles.chipOn]} onPress={() => setShow(k)}>
            <Text style={[styles.chipText, show === k && { color: "#fff" }]}>{l}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={styles.chips}>
        {["All", ...CATEGORIES.map((c) => c.name)].map((c) => (
          <Pressable key={c} style={[styles.chip, category === c && styles.chipOn]} onPress={() => setCategory(c)}>
            <Text style={[styles.chipText, category === c && { color: "#fff" }]}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        initialNumToRender={15}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 160 }}
        ListEmptyComponent={<Text style={styles.empty}>{onlyCheck ? "Nothing left to check here 🎉" : "No products found."}</Text>}
      />

      {!readOnly && changedIds.length > 0 && (
        <View style={styles.saveBar}>
          <Pressable style={styles.discard} onPress={() => setEdits({})} disabled={saving}>
            <Text style={styles.discardText}>Undo</Text>
          </Pressable>
          <Pressable style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>💾 Save {changedIds.length} change(s)</Text>}
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Current pack-size setting: "auto" | "none" | [{ label, price, mrp }]. */
function sizeMode(product, edit) {
  if (edit !== undefined) return edit;
  if (product.variants == null || product.variants === "") return "auto";
  const list = parseVariants(product.variants) || [];
  return list.length ? list : "none";
}

/**
 * "Pack sizes" under a product in Prices: the weights the customer can pick (250g / 500g / 1kg).
 * Automatic = worked out from the main price; or the admin types their own sizes and prices.
 */
function PackSizes({ product, edit, onChange, readOnly }) {
  const [open, setOpen] = useState(false);
  const mode = sizeMode(product, edit);
  const auto = brandOf(product) ? [] : suggestedVariants(product);
  const shown = mode === "auto" ? auto : mode === "none" ? [] : mode;
  const summary = shown.length >= 2 ? shown.map((v) => `${v.label} ₹${v.price}`).join(" · ") : "Only one size";
  const kind = mode === "auto" ? "automatic" : mode === "none" ? "off" : "my own";

  const setRow = (i, key, v) => onChange(mode.map((r, j) => (j === i ? { ...r, [key]: key === "label" ? v : num(v) } : r)));
  const custom = () => onChange((auto.length ? auto : [{ label: String(product.unit || "").replace(/^per\s+/i, ""), price: num(product.price), mrp: "" }]).map(({ label, price, mrp }) => ({ label, price, mrp })));

  return (
    <View style={styles.sizes}>
      <Pressable onPress={() => setOpen(!open)} style={styles.sizesHead}>
        <Text style={styles.sizesTitle}>⚖️ Pack sizes ({kind})</Text>
        <Text style={styles.sizesSummary} numberOfLines={open ? 3 : 1}>
          {summary}
        </Text>
        <Text style={styles.sizesArrow}>{open ? "▲" : "▼"}</Text>
      </Pressable>
      {open && (
        <View style={{ marginTop: 8 }}>
          {!readOnly && (
            <View style={styles.modeRow}>
              {[["auto", "Automatic"], ["custom", "My own sizes"], ["none", "No sizes"]].map(([k, l]) => {
                const on = k === "custom" ? Array.isArray(mode) : mode === k;
                return (
                  <Pressable key={k} style={[styles.chip, on && styles.chipOn]} onPress={() => (k === "custom" ? !on && custom() : onChange(k))}>
                    <Text style={[styles.chipText, on && { color: "#fff" }]}>{l}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {mode === "auto" && (
            <Text style={styles.sizesHelp}>
              {auto.length
                ? "Prices are worked out from the main price above (same rate per kg / litre). Choose \"My own sizes\" to change them."
                : brandOf(product)
                  ? "Branded packet - customers buy it as one pack. Choose \"My own sizes\" to add sizes."
                  : "No automatic sizes for this product. Choose \"My own sizes\" to add them."}
            </Text>
          )}
          {mode === "none" && <Text style={styles.sizesHelp}>Customers buy this as one pack ({String(product.unit || "").replace(/^per\s+/i, "")}).</Text>}
          {Array.isArray(mode) && (
            <>
              {mode.map((r, i) => (
                <View key={i} style={styles.sizeRow}>
                  <Box label="Size (e.g. 250g)" value={r.label} onChange={(v) => setRow(i, "label", v)} readOnly={readOnly} />
                  <Box label="Price ₹" value={r.price} onChange={(v) => setRow(i, "price", v)} numeric strong readOnly={readOnly} />
                  <Box label="MRP ₹" value={r.mrp} onChange={(v) => setRow(i, "mrp", v)} numeric readOnly={readOnly} />
                  {!readOnly && (
                    <Pressable style={styles.sizeDel} onPress={() => onChange(mode.filter((_, j) => j !== i))} accessibilityLabel="Remove size">
                      <Text style={styles.sizeDelText}>✕</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              {!readOnly && (
                <Pressable style={styles.addSize} onPress={() => onChange([...mode, { label: "", price: "", mrp: "" }])}>
                  <Text style={styles.addSizeText}>+ Add size</Text>
                </Pressable>
              )}
              <Text style={styles.sizesHelp}>Tip: keep the main pack size ({String(product.unit || "").replace(/^per\s+/i, "")}) in this list too.</Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

function Box({ label, value, onChange, numeric, wide, strong, readOnly }) {
  return (
    <View style={[styles.box, wide && { flexBasis: 130, flexGrow: 2 }]}>
      <Text style={styles.boxLabel}>{label}</Text>
      <TextInput
        style={[styles.input, strong && styles.inputStrong]}
        value={String(value ?? "")}
        onChangeText={onChange}
        editable={!readOnly}
        keyboardType={numeric ? "numeric" : "default"}
        selectTextOnFocus
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: "bold", color: GREEN, marginTop: 8 },
  sub: { fontSize: 13, color: "#777", marginTop: 4, marginBottom: 10, lineHeight: 18 },
  search: { borderWidth: 1, borderColor: "#ddd", borderRadius: 12, padding: 11, backgroundColor: "#fff", fontSize: 14 },
  filterRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 },
  toggle: { borderWidth: 1.5, borderColor: "#856404", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  toggleOn: { backgroundColor: "#856404" },
  toggleText: { fontSize: 12, fontWeight: "700", color: "#856404" },
  count: { fontSize: 12, color: "#888" },
  chips: { gap: 6, paddingVertical: 10 },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#fff" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12, color: "#444", fontWeight: "600" },
  row: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#eee", padding: 12, marginBottom: 10 },
  rowHidden: { opacity: 0.55 },
  rowEdited: { borderColor: ACCENT },
  rowHead: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  emoji: { fontSize: 24 },
  name: { fontSize: 14, fontWeight: "700", color: GREEN },
  nameTa: { fontSize: 12, color: "#777", marginTop: 1 },
  flag: { fontSize: 11, color: "#856404", fontWeight: "700", marginTop: 3 },
  editedTag: { fontSize: 11, color: ACCENT, fontWeight: "700", marginTop: 3 },
  sellBox: { alignItems: "center" },
  sellLabel: { fontSize: 10, color: "#888", fontWeight: "700" },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10, alignItems: "flex-end" },
  box: { flexBasis: 80, flexGrow: 1 },
  boxLabel: { fontSize: 10, color: "#888", fontWeight: "700", marginBottom: 3 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 7, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  inputStrong: { borderColor: GREEN, fontWeight: "800" },
  okBtn: { backgroundColor: "#E8F1E4", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  okText: { color: GREEN, fontWeight: "700", fontSize: 12 },
  sizes: { marginTop: 10, borderTopWidth: 1, borderTopColor: "#F0EEE8", paddingTop: 8 },
  sizesHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  sizesTitle: { fontSize: 12, fontWeight: "800", color: GREEN },
  sizesSummary: { flex: 1, fontSize: 12, color: "#777" },
  sizesArrow: { fontSize: 11, color: "#888" },
  sizesHelp: { fontSize: 12, color: "#777", lineHeight: 17, marginTop: 4 },
  modeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  sizeRow: { flexDirection: "row", gap: 8, alignItems: "flex-end", marginTop: 6 },
  sizeDel: { width: 34, height: 34, borderRadius: 8, borderWidth: 1, borderColor: "#eee", alignItems: "center", justifyContent: "center" },
  sizeDelText: { color: "#B3261E", fontWeight: "800" },
  addSize: { alignSelf: "flex-start", marginTop: 8, borderWidth: 1.5, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  addSizeText: { color: GREEN, fontWeight: "700", fontSize: 12 },
  empty: { textAlign: "center", color: "#888", marginTop: 30 },
  saveBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 70,
    flexDirection: "row",
    gap: 10,
    backgroundColor: "#fff",
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#eee",
    boxShadow: "0 -4px 16px rgba(0,0,0,0.08)",
  },
  discard: { borderWidth: 1.5, borderColor: "#ccc", borderRadius: 12, paddingHorizontal: 16, justifyContent: "center" },
  discardText: { color: "#555", fontWeight: "700" },
  saveBtn: { flex: 1, backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
});
