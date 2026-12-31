import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { useLang } from "../../lib/i18n";
import { loadSuppliers, saveSupplier, setSupplierActive, supplierProblem } from "../../lib/suppliers";

// Supplier master: Admin -> Master -> Suppliers (Kadai Veedhi's own, shopId "") and the shop screen's
// Suppliers page (shopId = that shop; Tamil + English). Add / Edit / Remove (hidden) / Restore.
// Lists are private: firestore.rules lets only the right people read them.
const EMPTY = { id: "", name: "", phone: "", items: "", gstin: "" };

export default function SupplierPanel({ shopId = "", canAdd = false, canEdit = false, canRemove = false, shopMode = false, onChange }) {
  const { t } = useLang();
  const tt = (s, v) => (shopMode ? t(s, v) : v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s);
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setList(await loadSuppliers(shopId));
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, [shopId]);
  useEffect(() => {
    load();
  }, [load]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    const problem = supplierProblem(form, list || []);
    if (problem) return showAlert(tt("Check the details"), tt(problem.replace(/"[^"]*"/, '"{name}"'), { name: (problem.match(/"([^"]*)"/) || [])[1] || "" }));
    setBusy("save");
    setMsg("");
    try {
      await saveSupplier(shopId, form);
      setMsg(`✅ ${tt(form.id ? "Saved {name}." : "Added {name}.", { name: form.name.trim() })}`);
      setForm(null);
      await load();
      onChange?.();
    } catch (e) {
      showAlert(tt("Not saved"), e.message);
    } finally {
      setBusy("");
    }
  };
  const toggle = async (s, on) => {
    setBusy(s.id);
    setMsg("");
    try {
      await setSupplierActive(shopId, s.id, on);
      setMsg(on ? `✅ ${tt("{name} is back in the list.", { name: s.name })}` : `🗑 ${tt("Removed {name}.", { name: s.name })}`);
      await load();
      onChange?.();
    } catch (e) {
      showAlert(tt("Not changed"), e.message);
    } finally {
      setBusy("");
    }
  };

  const active = (list || []).filter((s) => s.active);
  const removed = (list || []).filter((s) => !s.active);

  return (
    <View style={styles.wrap} nativeID="supplier-panel">
      {shopMode ? null : <Text style={styles.crumb}>🗂️ Master</Text>}
      <Text style={styles.h1}>📇 {tt("Suppliers")}</Text>
      <Text style={styles.muted}>{tt("Your distributors and wholesalers. Pick one in Low stock → Order from distributor to send the list on WhatsApp. Only you can see this list.")}</Text>
      {error ? <Text style={styles.bad}>⚠️ {error}</Text> : null}
      {msg ? (
        <Text nativeID="supplier-msg" style={styles.ok}>
          {msg}
        </Text>
      ) : null}

      {form ? (
        <View style={styles.card} nativeID="supplier-form">
          <Text style={styles.h2}>{form.id ? `✏️ ${form.name}` : `➕ ${tt("Add a supplier")}`}</Text>
          <TextInput nativeID="sup-name" value={form.name} onChangeText={set("name")} maxLength={60} placeholder={tt("Name (e.g. Sri Murugan Traders)")} placeholderTextColor="#999" style={styles.input} />
          <TextInput nativeID="sup-phone" value={form.phone} onChangeText={(v) => set("phone")(v.replace(/[^\d]/g, "").slice(0, 10))} keyboardType="phone-pad" placeholder={tt("WhatsApp mobile number")} placeholderTextColor="#999" style={styles.input} />
          <TextInput nativeID="sup-items" value={form.items} onChangeText={set("items")} maxLength={200} placeholder={tt("What they supply (optional, e.g. Rice, dal)")} placeholderTextColor="#999" style={styles.input} />
          <TextInput nativeID="sup-gstin" value={form.gstin} onChangeText={(v) => set("gstin")(v.toUpperCase())} maxLength={15} autoCapitalize="characters" placeholder={tt("GSTIN (optional)")} placeholderTextColor="#999" style={styles.input} />
          <View style={styles.btnRow}>
            <Pressable nativeID="sup-save" disabled={!!busy} onPress={save} style={[styles.btn, styles.btnSolid]}>
              {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>{form.id ? tt("Save") : tt("Add")}</Text>}
            </Pressable>
            <Pressable nativeID="sup-cancel" onPress={() => setForm(null)} style={styles.btn}>
              <Text style={styles.btnText}>{tt("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : canAdd ? (
        <Pressable nativeID="sup-add" onPress={() => { setForm({ ...EMPTY }); setMsg(""); }} style={[styles.btn, styles.btnSolid, { alignSelf: "flex-start" }]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>➕ {tt("Add a supplier")}</Text>
        </Pressable>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.h2}>
          {tt("Suppliers")} ({active.length})
        </Text>
        {list === null ? <ActivityIndicator color="#1A2E1A" /> : null}
        {list && !active.length ? <Text style={styles.muted}>{tt("No suppliers yet.")}</Text> : null}
        {active.map((s) => (
          <View key={s.id} nativeID={`sup-row-${s.id}`} style={styles.row}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <Text style={styles.name}>{s.name}</Text>
              <Text style={styles.small}>
                📱 {s.phone}
                {s.items ? ` · ${s.items}` : ""}
                {s.gstin ? ` · GSTIN ${s.gstin}` : ""}
              </Text>
            </View>
            {busy === s.id ? (
              <ActivityIndicator color="#1A2E1A" />
            ) : (
              <View style={styles.btnRow}>
                <Pressable onPress={() => Linking.openURL(`https://wa.me/91${s.phone}`)} style={styles.small2}>
                  <Text style={styles.smallBtnText}>💬</Text>
                </Pressable>
                {canEdit ? (
                  <Pressable nativeID={`sup-edit-${s.id}`} onPress={() => { setForm({ ...s }); setMsg(""); }} style={styles.small2}>
                    <Text style={styles.smallBtnText}>✏️ {tt("Edit")}</Text>
                  </Pressable>
                ) : null}
                {canRemove ? (
                  <Pressable nativeID={`sup-remove-${s.id}`} onPress={() => toggle(s, false)} style={styles.small2}>
                    <Text style={styles.smallBtnText}>🗑 {tt("Remove")}</Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
        ))}
      </View>

      {removed.length && canRemove ? (
        <View style={styles.card} nativeID="sup-removed">
          <Text style={styles.h2}>
            🗑 {tt("Removed")} ({removed.length})
          </Text>
          {removed.map((s) => (
            <View key={s.id} nativeID={`sup-removed-${s.id}`} style={[styles.row, { opacity: 0.6 }]}>
              <Text style={[styles.name, { flex: 1 }]}>
                {s.name} · {s.phone}
              </Text>
              {busy === s.id ? (
                <ActivityIndicator color="#1A2E1A" />
              ) : (
                <Pressable nativeID={`sup-restore-${s.id}`} onPress={() => toggle(s, true)} style={styles.small2}>
                  <Text style={styles.smallBtnText}>↩️ {tt("Restore")}</Text>
                </Pressable>
              )}
            </View>
          ))}
          {shopMode ? null : <Text style={styles.small}>The owner can also delete them for good from Admin → Bin.</Text>}
        </View>
      ) : null}
      <View style={{ height: 60 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 820 },
  crumb: { fontSize: 13, fontWeight: "700", color: "#6B7468" },
  h1: { fontSize: 22, fontWeight: "800", color: "#1A2E1A" },
  h2: { fontSize: 16, fontWeight: "800", color: "#1A2E1A", marginBottom: 8 },
  muted: { color: "#6B7468", fontSize: 13, lineHeight: 19 },
  small: { color: "#6B7468", fontSize: 12, marginTop: 2 },
  bad: { color: "#B3261E", fontWeight: "700" },
  ok: { color: "#155724", fontWeight: "700" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#E7E2D6" },
  input: { borderWidth: 1, borderColor: "#E7E2D6", borderRadius: 10, padding: 11, fontSize: 15, marginBottom: 8, backgroundColor: "#FAF7F0", color: "#1A2E1A" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F0ECE2", flexWrap: "wrap" },
  name: { fontSize: 15, fontWeight: "700", color: "#1A2E1A" },
  btnRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  btn: { borderWidth: 1.5, borderColor: "#1A2E1A", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: "#1A2E1A" },
  btnText: { fontWeight: "800", color: "#1A2E1A", fontSize: 14 },
  small2: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#FAF7F0" },
  smallBtnText: { fontSize: 13, fontWeight: "700", color: "#1A2E1A" },
});
