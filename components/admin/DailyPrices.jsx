import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { refreshCatalog } from "../../lib/catalog";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "../../lib/session";
import { saveStoreSettings, useStoreSettings } from "../../lib/storeSettings";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
// categories whose prices change day to day (fresh fruit yes, "Nuts & Dry Fruits" no)
const isDaily = (cat) => /veg|egg|oil|greens|keerai/i.test(cat) || (/fruit/i.test(cat) && !/dry/i.test(cat));
const num = (v) => String(v ?? "").replace(/[^\d.]/g, "");

/**
 * Admin -> 💰 Prices -> ⚡ Today's prices (PLAN.md Phase 1): one screen with only the items whose price
 * changes every day (vegetables, eggs, oil + any product you pin), big price boxes, one Save.
 */
export default function DailyPrices({ products, onSaved, readOnly }) {
  const s = useStoreSettings();
  const pinned = useMemo(() => {
    try {
      return new Set(JSON.parse(s.dailyPriceIds || "[]"));
    } catch {
      return new Set();
    }
  }, [s.dailyPriceIds]);
  const [edits, setEdits] = useState({});
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const daily = products.filter((p) => !p.deleted && (isDaily(p.category || "") || pinned.has(p.id))).sort((a, b) => String(a.category).localeCompare(String(b.category)) || a.name.localeCompare(b.name));
  const sq = q.trim().toLowerCase();
  const toPin = sq ? products.filter((p) => !p.deleted && !daily.some((d) => d.id === p.id) && p.name.toLowerCase().includes(sq)).slice(0, 8) : [];
  const changed = Object.keys(edits).filter((id) => num(edits[id]) && num(edits[id]) !== num(products.find((p) => p.id === id)?.price));

  const pin = async (id, on) => {
    const next = new Set(pinned);
    if (on) next.add(id);
    else next.delete(id);
    try {
      await saveStoreSettings({ ...s, dailyPriceIds: JSON.stringify([...next]) });
    } catch (e) {
      showAlert("Could not save", e.message);
    }
  };

  const save = async () => {
    if (!changed.length) return;
    const bad = changed.find((id) => !(Number(num(edits[id])) > 0));
    if (bad) return showAlert("Check price", "Every price must be above 0.");
    setSaving(true);
    try {
      const writes = changed.map((id) => {
        const p = products.find((x) => x.id === id);
        const fields = { name: { stringValue: p.name }, price: { stringValue: num(edits[id]) }, priceUpdatedAt: { stringValue: new Date().toISOString() } };
        let name = p.adminPath;
        if (!name) {
          // built-in product never edited before -> its fixed Admin record, linked with baseId
          name = `${DOC_ROOT}/adminProducts/base_${p.id}`;
          fields.baseId = { stringValue: p.id };
        }
        return { update: { name, fields }, updateMask: { fieldPaths: Object.keys(fields) } };
      });
      const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ writes }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error?.message || `Save failed (${res.status})`);
      setEdits({});
      await onSaved?.();
      refreshCatalog();
      showAlert("Saved ✓", `${writes.length} price(s) updated on the website.`);
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 10 }} nativeID="daily-prices">
      <Text style={styles.help}>
        Today&apos;s prices for items that change every day. Vegetables, eggs and oil show here by themselves (by category); pin any other product with ☆. Type
        the new prices and tap Save once.
      </Text>
      {daily.length === 0 ? <Text style={styles.muted}>No daily items yet - pin products below.</Text> : null}
      {daily.map((p) => (
        <View key={p.id} style={styles.row} nativeID={`daily-${p.id}`}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>
              {p.emoji || "🛒"} {p.name}
            </Text>
            <Text style={styles.small}>
              {p.unit} · {p.category} · now ₹{p.price}
            </Text>
          </View>
          <Text style={styles.rupee}>₹</Text>
          <TextInput
            nativeID={`daily-price-${p.id}`}
            editable={!readOnly}
            value={edits[p.id] ?? String(p.price ?? "")}
            onChangeText={(v) => setEdits((e) => ({ ...e, [p.id]: num(v) }))}
            keyboardType="numeric"
            selectTextOnFocus
            style={[styles.price, edits[p.id] !== undefined && num(edits[p.id]) !== num(p.price) && styles.priceChanged]}
          />
          {pinned.has(p.id) && !readOnly ? (
            <Pressable onPress={() => pin(p.id, false)} hitSlop={8}>
              <Text style={styles.star}>★</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {!readOnly ? (
        <>
          <Pressable nativeID="daily-save" onPress={save} disabled={saving || !changed.length} style={[styles.save, (!changed.length || saving) && { opacity: 0.5 }]}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>💾 Save {changed.length || ""} price{changed.length === 1 ? "" : "s"}</Text>}
          </Pressable>
          <Text style={styles.sub}>☆ Add another product to this screen</Text>
          <TextInput nativeID="daily-pin-search" value={q} onChangeText={setQ} placeholder="Search a product, e.g. onion, egg, groundnut oil" placeholderTextColor="#999" style={styles.search} />
          {toPin.map((p) => (
            <Pressable key={p.id} onPress={() => pin(p.id, true)} style={styles.pinRow}>
              <Text style={styles.small}>
                ☆ {p.name} · {p.unit} · ₹{p.price}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  help: { color: "#555", lineHeight: 19 },
  muted: { color: "#777", textAlign: "center", marginVertical: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#eee", padding: 10 },
  name: { fontWeight: "800", color: GREEN, fontSize: 15 },
  small: { color: "#777", fontSize: 12 },
  rupee: { fontSize: 20, fontWeight: "800", color: GREEN },
  price: { width: 90, fontSize: 20, fontWeight: "800", borderWidth: 1.5, borderColor: "#ccc", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, textAlign: "right", color: GREEN },
  priceChanged: { borderColor: ACCENT, backgroundColor: "#FFF3EC" },
  star: { fontSize: 22, color: "#E8A317" },
  save: { backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  sub: { fontWeight: "800", color: GREEN, marginTop: 8 },
  search: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, color: "#222", backgroundColor: "#fff" },
  pinRow: { backgroundColor: "#FAFAF7", padding: 8, borderRadius: 8 },
});
