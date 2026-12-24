import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DistributorOrder from "./DistributorOrder";
import { showAlert } from "../../lib/alert";
import { refreshCatalog } from "../../lib/catalog";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "../../lib/session";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
export const DEFAULT_LOW_STOCK = 10;
/** A product's alert level (its own, else 10). */
export const lowLevelOf = (p) => (Number(p.lowStockAt) > 0 ? Number(p.lowStockAt) : DEFAULT_LOW_STOCK);
/** Products at or below their alert level (only counted ones - with an Admin record). */
export const lowStockList = (products) => products.filter((p) => !p.hidden && !p.deleted && p.adminPath && (p.stock ?? 100) <= lowLevelOf(p)).sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0));

/** Admin -> 📊 Dashboard -> ⚠️ Low stock (PLAN.md): items at or below the level you set per item. */
export default function LowStockPanel({ products, onSaved, canEdit, canAddSupplier }) {
  const low = lowStockList(products);
  const [levels, setLevels] = useState({});
  const [open, setOpen] = useState(false);
  if (!low.length) return null;
  const saveLevel = async (p) => {
    const lvl = Math.max(1, parseInt(levels[p.id], 10) || 0);
    try {
      const name = p.adminPath.includes("/documents/") ? p.adminPath : `${DOC_ROOT}/${p.adminPath}`;
      const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ writes: [{ update: { name, fields: { lowStockAt: { integerValue: String(lvl) } } }, updateMask: { fieldPaths: ["lowStockAt"] } }] }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setLevels((l) => ({ ...l, [p.id]: undefined }));
      refreshCatalog();
      await onSaved?.();
    } catch (e) {
      showAlert("Could not save", e.message);
    }
  };
  return (
    <View style={styles.card} nativeID="low-stock">
      <Pressable onPress={() => setOpen(!open)} style={styles.head}>
        <Text style={styles.title}>⚠️ Low stock: {low.length} item{low.length === 1 ? "" : "s"}</Text>
        <Text style={styles.link}>{open ? "▴ Hide" : "▾ Show"}</Text>
      </Pressable>
      {!open ? <Text style={styles.small}>{low.slice(0, 4).map((p) => `${p.name} (${p.stock ?? 0})`).join(", ")}{low.length > 4 ? " ..." : ""}</Text> : null}
      {open
        ? low.map((p) => (
            <View key={p.id} style={styles.row} nativeID={`low-${p.id}`}>
              <Text style={[styles.name, (p.stock ?? 0) <= 0 && { color: "#B3261E" }]} numberOfLines={1}>
                {p.name} · {p.unit}
              </Text>
              <Text style={styles.stock}>{p.stock ?? 0} left</Text>
              <Text style={styles.small}>alert at</Text>
              <TextInput
                editable={canEdit}
                value={levels[p.id] ?? String(lowLevelOf(p))}
                onChangeText={(v) => setLevels((l) => ({ ...l, [p.id]: v.replace(/\D/g, "") }))}
                keyboardType="number-pad"
                style={styles.input}
              />
              {levels[p.id] !== undefined && canEdit ? (
                <Pressable onPress={() => saveLevel(p)} style={styles.btn}>
                  <Text style={styles.btnText}>💾</Text>
                </Pressable>
              ) : null}
            </View>
          ))
        : null}
      {open ? (
        <DistributorOrder
          shopName="Kadai Veedhi"
          canAddSupplier={canAddSupplier}
          items={low.map((p) => ({ id: p.id, name: p.name, unit: p.unit, stock: p.stock ?? 0, qty: Math.max(lowLevelOf(p) * 2 - (p.stock ?? 0), lowLevelOf(p)) }))}
        />
      ) : null}
      <Text style={styles.small}>Change stock in Products / Prices. The default alert level is {DEFAULT_LOW_STOCK}.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFF3CD", borderRadius: 12, padding: 12, gap: 6, borderWidth: 1, borderColor: "#F0D78C", marginBottom: 12 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontWeight: "800", color: "#8A5A00", fontSize: 16 },
  link: { color: "#8A5A00", fontWeight: "700" },
  small: { color: "#7a6a40", fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#F0D78C", paddingTop: 6 },
  name: { flex: 1, color: "#333", fontWeight: "600" },
  stock: { fontWeight: "800", color: "#8A5A00", width: 60, textAlign: "right" },
  input: { width: 54, borderWidth: 1, borderColor: "#d8c48a", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: "#fff", textAlign: "center" },
  btn: { borderWidth: 1, borderColor: "#8A5A00", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  btnText: { color: "#8A5A00" },
});
