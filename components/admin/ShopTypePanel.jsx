import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { saveMaster, setMasterActive } from "../../lib/masters";
import { fetchAllShops } from "../../lib/shops";
import { DEFAULT_TYPE, SHOPTYPE_KIND, STARTER_TYPES, isStarterType, loadShopTypes, mergeTypes, newTypeId, typeProblem } from "../../lib/shopTypes";
import { autoTamil } from "../../lib/tamil";

// Admin -> 🗂️ Master -> Shop types (owner only; firestore.rules blocks staff and shops).
// Add / Edit / Remove (hidden, Restore here or from the 🗑 Bin). A new type works like one of the four
// starting types (lib/shopTypes.js); that is chosen once. Grocery is every shop's default, so it stays.
const EMPTY = { id: "", name: "", nameTa: "", emoji: "", key: "other" };

export default function ShopTypePanel() {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setList(await loadShopTypes());
    } catch (e) {
      setError(e.message);
      setList(mergeTypes());
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!list) return <ActivityIndicator style={{ marginTop: 30 }} color="#1A2E1A" />;
  const active = list.filter((t) => t.active);
  const removed = list.filter((t) => !t.active);
  const nameOf = (key) => list.find((t) => t.id === `st-${key}`)?.name || key;
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const run = async (key, fn, done) => {
    setBusy(key);
    setMsg("");
    try {
      await fn();
      setMsg(done);
      await load();
      return true;
    } catch (e) {
      showAlert("Not saved", e.message);
      return false;
    } finally {
      setBusy("");
    }
  };
  /** A starting type is saved the first time it is changed. */
  const put = (t, data) => {
    if (t.saved) return saveMaster({ id: t.id, ...data });
    const { id, kind, parent, name, nameTa, emoji, order } = t;
    return saveMaster({ createId: id, kind, parent, name, nameTa, emoji, order, ...data });
  };

  const save = async () => {
    const problem = typeProblem(form.name, list, form.id);
    if (problem) return showAlert("Check the name", problem);
    const name = form.name.trim();
    const ok = await run(
      "save",
      async () => {
        const data = { name, nameTa: form.nameTa.trim() || (await autoTamil(name, "type").catch(() => "")), emoji: form.emoji.trim() || "🏪" };
        if (form.id) await put(list.find((t) => t.id === form.id), data);
        else await saveMaster({ createId: newTypeId(form.key), kind: SHOPTYPE_KIND, parent: form.key, ...data });
      },
      form.id ? `✅ Saved "${name}".` : `✅ Added "${name}".`,
    );
    if (ok) setForm(EMPTY);
  };

  // a type that shops still have is not removed
  const remove = async (t) => {
    setBusy(t.id);
    try {
      const used = (await fetchAllShops()).filter((s) => s.shopType === t.id);
      if (used.length) return showAlert("Still in use", `${used.length} shop(s) have the type "${t.name}": ${used.slice(0, 5).map((s) => s.shopName).join(", ")}${used.length > 5 ? " ..." : ""}. Change their type first, then remove it.`);
    } catch (e) {
      return showAlert("Not removed", e.message);
    } finally {
      setBusy("");
    }
    await toggle(t, false);
  };
  const toggle = (t, on) => run(t.id, () => (t.saved ? setMasterActive(t.id, on) : put(t, { active: on })), on ? `✅ "${t.name}" is back in the list.` : `🗑 Removed "${t.name}".`);

  const row = (t) => (
    <View key={t.id} nativeID={`shoptype-row-${t.id}`} style={[styles.row, !t.active && styles.rowOff]}>
      <Text style={styles.rowEmoji}>{t.emoji || "🏪"}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName}>{t.name}</Text>
        {t.nameTa ? <Text style={styles.rowTa}>{t.nameTa}</Text> : <Text style={styles.rowMissing}>No Tamil name</Text>}
        {t.id === DEFAULT_TYPE ? <Text style={styles.muted}>Shops with no type are this type, so it cannot be removed.</Text> : isStarterType(t.id) ? null : <Text style={styles.muted}>Works like {nameOf(t.parent)}</Text>}
      </View>
      {busy === t.id ? (
        <ActivityIndicator color="#1A2E1A" />
      ) : error ? null : t.active ? (
        <View style={styles.rowBtns}>
          <Pressable
            nativeID={`shoptype-edit-${t.id}`}
            disabled={!!busy}
            onPress={() => {
              setForm({ id: t.id, name: t.name, nameTa: t.nameTa, emoji: t.emoji, key: t.parent });
              setMsg("");
            }}
            style={styles.smallBtn}
          >
            <Text style={styles.smallBtnText}>✏️ Edit</Text>
          </Pressable>
          {t.id === DEFAULT_TYPE ? null : (
            <Pressable nativeID={`shoptype-remove-${t.id}`} disabled={!!busy} onPress={() => remove(t)} style={styles.smallBtn}>
              <Text style={styles.smallBtnText}>🗑 Remove</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Pressable nativeID={`shoptype-restore-${t.id}`} disabled={!!busy} onPress={() => toggle(t, true)} style={styles.smallBtn}>
          <Text style={styles.smallBtnText}>↩️ Restore</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={styles.wrap} nativeID="shoptype-panel">
      <Text style={styles.crumb}>🗂️ Master</Text>
      <Text style={styles.h1}>🏬 Shop types</Text>
      <Text style={styles.muted}>The kinds of shops in Kadai Veedhi. Choose the type of a shop in Users → Shops → Add shop or Edit. A new shop chooses it when it signs up. Each type has its own categories and brands (Master). Everything else works like Grocery for now.</Text>
      {error ? (
        <View style={styles.card}>
          <Text nativeID="shoptype-error" style={styles.bad}>⚠️ {error} These are the four starting types. You can change them when the list loads.</Text>
          <Pressable nativeID="shoptype-retry" onPress={load} style={[styles.btn, { alignSelf: "flex-start", marginTop: 10 }]}>
            <Text style={styles.btnText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.h2}>{form.id ? "✏️ Change shop type" : "➕ Add a shop type"}</Text>
          <TextInput nativeID="shoptype-name" value={form.name} onChangeText={set("name")} maxLength={40} placeholder="English name, e.g. Bakery" placeholderTextColor="#999" style={styles.input} />
          <TextInput nativeID="shoptype-name-ta" value={form.nameTa} onChangeText={set("nameTa")} maxLength={60} placeholder="தமிழ் பெயர் - if empty, it is filled when you save" placeholderTextColor="#999" style={styles.input} />
          <TextInput nativeID="shoptype-emoji" value={form.emoji} onChangeText={set("emoji")} maxLength={8} placeholder="Emoji 🏪" placeholderTextColor="#999" style={[styles.input, { width: 120 }]} />
          {form.id ? null : (
            <>
              <Text style={styles.label}>Works like (cannot change later)</Text>
              <View style={styles.chips}>
                {STARTER_TYPES.map((t) => (
                  <Pressable key={t.id} nativeID={`shoptype-like-${t.parent}`} onPress={() => set("key")(t.parent)} style={[styles.chip, form.key === t.parent && styles.chipOn]}>
                    <Text style={[styles.chipText, form.key === t.parent && { color: "#fff" }]}>{nameOf(t.parent)}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
          <View style={styles.formRow}>
            <Pressable nativeID="shoptype-save" disabled={!!busy} onPress={save} style={styles.btn}>
              {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{form.id ? "Save" : "Add"}</Text>}
            </Pressable>
            {form.id ? (
              <Pressable nativeID="shoptype-cancel" onPress={() => setForm(EMPTY)} style={[styles.btn, styles.btnGhost]}>
                <Text style={[styles.btnText, { color: "#1A2E1A" }]}>Cancel</Text>
              </Pressable>
            ) : null}
          </View>
          {msg ? <Text nativeID="shoptype-msg" style={styles.ok}>{msg}</Text> : null}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.h2}>Shop types ({active.length})</Text>
        {active.map(row)}
      </View>

      {removed.length ? (
        <View style={styles.card}>
          <Text style={styles.h2}>🗑 Removed ({removed.length})</Text>
          {removed.map(row)}
        </View>
      ) : null}
      <View style={{ height: 80 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 820 },
  crumb: { fontSize: 13, fontWeight: "700", color: "#6B7468" },
  h1: { fontSize: 22, fontWeight: "800", color: "#1A2E1A" },
  h2: { fontSize: 16, fontWeight: "800", color: "#1A2E1A", marginBottom: 8 },
  muted: { color: "#6B7468", fontSize: 13, lineHeight: 19 },
  bad: { color: "#B3261E", fontWeight: "700" },
  ok: { color: "#155724", fontWeight: "700", marginTop: 8 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#E7E2D6" },
  label: { fontSize: 13, fontWeight: "700", color: "#1A2E1A", marginBottom: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  chipText: { color: "#1A2E1A", fontWeight: "700", fontSize: 13 },
  formRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: "#E7E2D6", borderRadius: 10, padding: 11, fontSize: 15, marginBottom: 8, backgroundColor: "#FAF7F0", color: "#1A2E1A" },
  btn: { backgroundColor: "#1A2E1A", borderRadius: 10, paddingVertical: 11, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  btnGhost: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#1A2E1A" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F0ECE2" },
  rowOff: { opacity: 0.6 },
  rowEmoji: { fontSize: 22, width: 30, textAlign: "center" },
  rowName: { fontSize: 15, fontWeight: "700", color: "#1A2E1A" },
  rowTa: { fontSize: 13, color: "#444" },
  rowMissing: { fontSize: 12, color: "#B3261E" },
  rowBtns: { flexDirection: "row", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#FAF7F0" },
  smallBtnText: { fontSize: 13, fontWeight: "700", color: "#1A2E1A" },
});
