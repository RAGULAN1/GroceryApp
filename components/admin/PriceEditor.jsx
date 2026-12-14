import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { refreshCatalog } from "../../lib/catalog";
import { CATEGORIES } from "../../lib/products";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "../../lib/session";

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
          stock: { integerValue: String(Math.max(0, parseInt(e.stock ?? p.stock ?? 100, 10) || 0)) },
          hidden: { booleanValue: !!(e.hidden ?? p.hidden) },
        };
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
