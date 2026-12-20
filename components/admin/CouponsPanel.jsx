import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { couponText, deleteCoupon, fetchCoupons, saveCoupon } from "../../lib/coupons";
import { cleanDate } from "../../lib/expiry";
import DateField from "../DateField";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const EMPTY = { code: "", type: "amount", value: "", maxDiscount: "", minOrder: "", firstOrderOnly: false, validTill: "", active: true, note: "" };

/** Admin -> 🎁 Combos -> 🎟️ Coupons (owner): first-order offer and seasonal discount codes. */
export default function CouponsPanel() {
  const [list, setList] = useState([]);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchCoupons()
      .then(setList)
      .catch(() => {});
  }, []);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (c = f) => {
    const validTill = c.validTill ? cleanDate(c.validTill) : "";
    if (c.validTill && !validTill) return showAlert("Check the date", "Type the date like 31-12-2026.");
    setBusy(true);
    try {
      const saved = await saveCoupon({ ...c, validTill });
      setList((l) => [...l.filter((x) => x.code !== saved.code), saved].sort((a, b) => a.code.localeCompare(b.code)));
      if (c === f) setF(EMPTY);
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.card} nativeID="coupons-panel">
      <Text style={styles.title}>🎟️ Coupons</Text>
      <Text style={styles.small}>Customers type the code at checkout. Example: FIRST50 = ₹50 off the first order; PONGAL10 = 10% off, up to ₹100, till a date.</Text>
      {list.map((c) => (
        <View key={c.code} style={styles.row} nativeID={`coupon-${c.code}`}>
          <Text style={[styles.code, !c.active && { opacity: 0.5 }]}>{c.code}</Text>
          <Text style={[styles.small, { flex: 1 }]}>{couponText(c)}</Text>
          <Switch value={c.active} onValueChange={(on) => save({ ...c, active: on })} />
          <Pressable onPress={() => showAlert(`Remove ${c.code}?`, "It goes to the 🗑 Bin.", [{ text: "Cancel", style: "cancel" }, { text: "Remove", onPress: () => deleteCoupon(c.code).then(() => setList((l) => l.filter((x) => x.code !== c.code))).catch((e) => showAlert("Could not remove", e.message)) }])}>
            <Text style={{ color: "#B3261E" }}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Text style={styles.sub}>New coupon</Text>
      <View style={styles.row}>
        <TextInput nativeID="coupon-code" value={f.code} onChangeText={(v) => set("code")(v.toUpperCase())} placeholder="CODE e.g. FIRST50" placeholderTextColor="#999" autoCapitalize="characters" style={[styles.input, { width: 150 }]} />
        {[["amount", "₹ off"], ["percent", "% off"]].map(([k, l]) => (
          <Pressable key={k} onPress={() => set("type")(k)} style={[styles.chip, f.type === k && styles.chipOn]}>
            <Text style={[styles.chipText, f.type === k && { color: "#fff" }]}>{l}</Text>
          </Pressable>
        ))}
        <TextInput nativeID="coupon-value" value={f.value} onChangeText={(v) => set("value")(v.replace(/\D/g, ""))} placeholder={f.type === "percent" ? "%" : "₹"} keyboardType="number-pad" placeholderTextColor="#999" style={[styles.input, { width: 70 }]} />
        {f.type === "percent" ? <TextInput value={f.maxDiscount} onChangeText={(v) => set("maxDiscount")(v.replace(/\D/g, ""))} placeholder="Max ₹" keyboardType="number-pad" placeholderTextColor="#999" style={[styles.input, { width: 80 }]} /> : null}
      </View>
      <View style={styles.row}>
        <TextInput value={f.minOrder} onChangeText={(v) => set("minOrder")(v.replace(/\D/g, ""))} placeholder="Min order ₹" keyboardType="number-pad" placeholderTextColor="#999" style={[styles.input, { width: 110 }]} />
        <Text style={styles.small}>Valid till</Text>
        <DateField english nativeID="coupon-till" value={f.validTill} onChange={set("validTill")} inputStyle={[styles.input, { width: 130, flex: 0 }]} />
        <Switch nativeID="coupon-first" value={f.firstOrderOnly} onValueChange={set("firstOrderOnly")} />
        <Text style={styles.small}>First order only</Text>
      </View>
      <Pressable nativeID="coupon-save" onPress={() => save()} disabled={busy} style={[styles.btn, busy && { opacity: 0.6 }]}>
        <Text style={styles.btnText}>＋ Save coupon</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 8, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "800", color: GREEN },
  sub: { fontWeight: "800", color: GREEN, marginTop: 6 },
  small: { color: "#666", fontSize: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  code: { fontWeight: "800", color: ACCENT, fontSize: 15, minWidth: 90 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: "#222" },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { color: GREEN, fontWeight: "700" },
  btn: { backgroundColor: ACCENT, borderRadius: 8, paddingVertical: 10, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
});
