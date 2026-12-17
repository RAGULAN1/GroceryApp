import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { refreshCatalog } from "../../lib/catalog";
import { EXPIRY_WARN_DAYS, cleanDate, daysLeft, expiringSoon, leftText } from "../../lib/expiry";
import { BASE_URL, FIREBASE_API_KEY, PROJECT_ID, authFetch } from "../../lib/session";

const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const show = (d) => (d ? d.split("-").reverse().join("-") : ""); // 2026-12-31 -> 31-12-2026

/**
 * Admin -> 📊 Dashboard -> ⏳ Expiry (PLAN.md): type the expiry date of the packets in stock;
 * items that expire within 15 days (or have expired) are shown here in red / orange.
 */
export default function ExpiryPanel({ products, onSaved, canEdit }) {
  const live = products.filter((p) => !p.hidden && !p.deleted);
  const soon = expiringSoon(live);
  const dated = live.filter((p) => daysLeft(p.expiry) !== null).sort((a, b) => a.expiry.localeCompare(b.expiry));
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(null);
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (p, value) => {
    const clean = value === "" ? "" : cleanDate(value);
    if (value !== "" && !clean) return showAlert("Check the date", "Type the date like 31-12-2026.");
    setBusy(true);
    try {
      const fields = { name: { stringValue: p.name }, expiry: { stringValue: clean } };
      let name = p.adminPath ? (p.adminPath.includes("/documents/") ? p.adminPath : `${DOC_ROOT}/${p.adminPath}`) : "";
      if (!name) {
        name = `${DOC_ROOT}/adminProducts/base_${p.id}`; // built-in product never edited before
        fields.baseId = { stringValue: p.id };
      }
      const res = await authFetch(`${BASE_URL}:commit?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ writes: [{ update: { name, fields }, updateMask: { fieldPaths: Object.keys(fields) } }] }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      setPick(null);
      setDate("");
      setQ("");
      refreshCatalog();
      await onSaved?.();
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };

  const sq = q.trim().toLowerCase();
  const matches = sq ? live.filter((p) => `${p.name} ${p.nameTa || ""}`.toLowerCase().includes(sq)).slice(0, 6) : [];
  const expired = soon.filter((x) => x.left < 0).length;

  return (
    <View style={[styles.card, soon.length ? styles.alert : null]} nativeID="expiry-panel">
      <Pressable onPress={() => setOpen(!open)} style={styles.head}>
        <Text style={styles.title}>
          ⏳ Expiry: {soon.length ? `${soon.length} item${soon.length === 1 ? "" : "s"} within ${EXPIRY_WARN_DAYS} days${expired ? ` (${expired} expired)` : ""}` : "nothing expiring soon"}
        </Text>
        <Text style={styles.link}>{open ? "▴ Hide" : "▾ Show"}</Text>
      </Pressable>
      {soon.map(({ item: p, left }) => (
        <View key={p.id} style={styles.row} nativeID={`expiry-${p.id}`}>
          <Text style={[styles.name, left < 0 && styles.red]} numberOfLines={1}>
            {p.name} · {p.unit}
          </Text>
          <Text style={[styles.left, left < 0 && styles.red]}>
            {show(p.expiry)} · {leftText(left)}
          </Text>
          {canEdit && open ? (
            <Pressable onPress={() => save(p, "")} style={styles.btn}>
              <Text style={styles.btnText}>🗑 Remove date</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {open ? (
        <View style={{ gap: 6, marginTop: 4 }}>
          {canEdit ? (
            <>
              <Text style={styles.small}>Add or change an expiry date (the date on the packets you have now):</Text>
              {pick ? (
                <View style={styles.row}>
                  <Text style={styles.name}>{pick.name}</Text>
                  <TextInput nativeID="expiry-date" value={date} onChangeText={setDate} placeholder="31-12-2026" placeholderTextColor="#aaa" style={styles.input} />
                  <Pressable nativeID="expiry-save" disabled={busy} onPress={() => save(pick, date)} style={styles.btnSolid}>
                    <Text style={styles.btnSolidText}>💾 Save</Text>
                  </Pressable>
                  <Pressable onPress={() => setPick(null)}>
                    <Text style={styles.link}>✕</Text>
                  </Pressable>
                </View>
              ) : (
                <TextInput nativeID="expiry-search" value={q} onChangeText={setQ} placeholder="Search product..." placeholderTextColor="#aaa" style={[styles.input, { width: "100%" }]} />
              )}
              {!pick
                ? matches.map((p) => (
                    <Pressable
                      key={p.id}
                      nativeID={`expiry-pick-${p.id}`}
                      onPress={() => {
                        setPick(p);
                        setDate(show(p.expiry));
                      }}
                      style={styles.pick}
                    >
                      <Text>
                        {p.emoji || "🛒"} {p.name} · {p.unit}
                        {p.expiry ? `  (now ${show(p.expiry)})` : ""}
                      </Text>
                    </Pressable>
                  ))
                : null}
            </>
          ) : null}
          {dated.length ? <Text style={styles.small}>All dated items: {dated.map((p) => `${p.name} ${show(p.expiry)}`).join(", ")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 12, gap: 6, borderWidth: 1, borderColor: "#eee", marginBottom: 12 },
  alert: { backgroundColor: "#FDECEA", borderColor: "#F5B7B1" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { fontWeight: "800", color: "#8A2A1E", fontSize: 16, flex: 1 },
  link: { color: "#8A2A1E", fontWeight: "700" },
  small: { color: "#7a5a50", fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#f3d6d2", paddingTop: 6, flexWrap: "wrap" },
  name: { flex: 1, color: "#333", fontWeight: "600", minWidth: 120 },
  left: { fontWeight: "700", color: "#B26A00" },
  red: { color: "#B3261E" },
  input: { width: 130, borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#fff", color: "#222" },
  pick: { borderWidth: 1, borderColor: "#eee", borderRadius: 8, padding: 8, backgroundColor: "#fafafa" },
  btn: { borderWidth: 1, borderColor: "#8A2A1E", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  btnText: { color: "#8A2A1E", fontSize: 12, fontWeight: "700" },
  btnSolid: { backgroundColor: "#1A2E1A", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  btnSolidText: { color: "#fff", fontWeight: "800" },
});
