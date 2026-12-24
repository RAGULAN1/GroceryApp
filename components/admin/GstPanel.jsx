import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { saveMaster, setMasterActive } from "../../lib/masters";
import { GST_KIND, cleanRate, gstId, loadGstEntries, rateProblem, refreshGstRates } from "../../lib/gst";
import { GST_RATES } from "../../lib/shops";

// Admin -> 🗂️ Master -> GST rates (owner and Admins only; firestore.rules blocks staff and shops).
// Add / Edit / Remove (hidden, Restore here or from the 🗑 Bin). Old bills keep their own rate.
// Until something is saved, the starting list 0, 5, 18, 40 is used everywhere; the first change saves it.
const byRate = (a, b) => Number(a.name) - Number(b.name);

export default function GstPanel() {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [rate, setRate] = useState("");
  const [editId, setEditId] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const all = await loadGstEntries();
      setList(all.sort(byRate));
      refreshGstRates(all);
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!list) return <ActivityIndicator style={{ marginTop: 30 }} color="#1A2E1A" />;
  const saved = list.length > 0;
  const active = list.filter((e) => e.active);
  const removed = list.filter((e) => !e.active);

  /** Saves the starting list (fixed ids, so never doubled) the first time anything changes. */
  const ensureStarter = async () => {
    if (saved) return;
    for (const [i, r] of GST_RATES.entries()) await saveMaster({ createId: gstId(r), kind: GST_KIND, name: r, nameTa: "", parent: "", order: i * 10 });
  };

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

  const save = async () => {
    const entries = saved ? list : GST_RATES.map((r) => ({ id: gstId(r), name: r, active: true }));
    const problem = rateProblem(rate, entries, editId);
    if (problem) return showAlert("Check the rate", problem);
    const r = cleanRate(rate);
    const ok = await run(
      "save",
      async () => {
        await ensureStarter();
        if (editId) await saveMaster({ id: editId, name: r });
        // fixed id when free (an edited rate may still hold it), else a new automatic id
        else await saveMaster({ ...(list.some((e) => e.id === gstId(r)) ? {} : { createId: gstId(r) }), kind: GST_KIND, name: r, nameTa: "", parent: "", order: Math.round(Number(r) * 10) });
      },
      editId ? `✅ Saved ${r}%.` : `✅ Added ${r}%.`,
    );
    if (ok) {
      setRate("");
      setEditId("");
    }
  };

  const toggle = (e, on) =>
    run(
      e.id,
      async () => {
        await ensureStarter();
        await setMasterActive(e.id, on);
      },
      on ? `✅ ${e.name}% is back in the list.` : `🗑 Removed ${e.name}%. Items already saved with it keep it.`,
    );

  const startEdit = (e) => {
    setEditId(e.id);
    setRate(e.name);
    setMsg("");
  };

  const shown = saved ? active : GST_RATES.map((r) => ({ id: gstId(r), name: r, active: true, starter: true }));

  return (
    <View style={styles.wrap} nativeID="gst-panel">
      <Text style={styles.crumb}>🗂️ Master</Text>
      <Text style={styles.h1}>🧾 GST rates</Text>
      <Text style={styles.muted}>
        The GST rates partner shops can choose for their products. Removing a rate does not change items or bills already saved with it - the shop sees a note to choose the correct rate.
      </Text>
      {error ? <Text style={styles.bad}>⚠️ {error}</Text> : null}
      {!saved && !error ? (
        <Text nativeID="gst-starter-note" style={styles.note}>
          Starting list (not saved yet): 0, 5, 18, 40. Your first change saves it.
        </Text>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.h2}>{editId ? "✏️ Change rate" : "➕ Add a rate"}</Text>
        <View style={styles.formRow}>
          <TextInput
            nativeID="gst-rate-input"
            value={rate}
            onChangeText={setRate}
            keyboardType="decimal-pad"
            placeholder="e.g. 5"
            placeholderTextColor="#999"
            maxLength={6}
            style={styles.input}
            onSubmitEditing={save}
          />
          <Text style={styles.pct}>%</Text>
          <Pressable nativeID="gst-save" disabled={!!busy} onPress={save} style={styles.btn}>
            {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{editId ? "Save" : "Add"}</Text>}
          </Pressable>
          {editId ? (
            <Pressable
              nativeID="gst-cancel"
              onPress={() => {
                setEditId("");
                setRate("");
              }}
              style={[styles.btn, styles.btnGhost]}
            >
              <Text style={[styles.btnText, { color: "#1A2E1A" }]}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.muted}>A number from 0 to 100.</Text>
        {msg ? (
          <Text nativeID="gst-msg" style={styles.ok}>
            {msg}
          </Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Rates in use ({shown.length})</Text>
        {shown.map((e) => (
          <View key={e.id} nativeID={`gst-row-${e.name}`} style={styles.row}>
            <Text style={styles.rowName}>{e.name}%</Text>
            {busy === e.id ? (
              <ActivityIndicator color="#1A2E1A" />
            ) : (
              <View style={styles.rowBtns}>
                <Pressable nativeID={`gst-edit-${e.name}`} onPress={() => startEdit(e)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>✏️ Edit</Text>
                </Pressable>
                <Pressable nativeID={`gst-remove-${e.name}`} onPress={() => toggle(e, false)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>🗑 Remove</Text>
                </Pressable>
              </View>
            )}
          </View>
        ))}
        {!shown.length ? <Text style={styles.muted}>No rates. Add one above.</Text> : null}
      </View>

      {removed.length ? (
        <View style={styles.card}>
          <Text style={styles.h2}>🗑 Removed ({removed.length})</Text>
          {removed.map((e) => (
            <View key={e.id} nativeID={`gst-removed-${e.name}`} style={[styles.row, styles.rowOff]}>
              <Text style={styles.rowName}>{e.name}%</Text>
              {busy === e.id ? (
                <ActivityIndicator color="#1A2E1A" />
              ) : (
                <Pressable nativeID={`gst-restore-${e.name}`} onPress={() => toggle(e, true)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>↩️ Restore</Text>
                </Pressable>
              )}
            </View>
          ))}
          <Text style={styles.muted}>The owner can also delete them for good from Admin → Bin.</Text>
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
  note: { color: "#856404", fontSize: 13 },
  bad: { color: "#B3261E", fontWeight: "700" },
  ok: { color: "#155724", fontWeight: "700", marginTop: 8 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#E7E2D6" },
  formRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: "#E7E2D6", borderRadius: 10, padding: 11, fontSize: 15, width: 110, backgroundColor: "#FAF7F0", color: "#1A2E1A" },
  pct: { fontSize: 16, fontWeight: "800", color: "#1A2E1A" },
  btn: { backgroundColor: "#1A2E1A", borderRadius: 10, paddingVertical: 11, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  btnGhost: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#1A2E1A" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F0ECE2" },
  rowOff: { opacity: 0.6 },
  rowName: { flex: 1, fontSize: 16, fontWeight: "800", color: "#1A2E1A" },
  rowBtns: { flexDirection: "row", gap: 6 },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#FAF7F0" },
  smallBtnText: { fontSize: 13, fontWeight: "700", color: "#1A2E1A" },
});
