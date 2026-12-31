import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DateField from "../DateField";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { shopCan } from "../../lib/roles";
import { addSupplierDue, duesBySupplier, loadSupplierDues, ymd } from "../../lib/shopBooks";
import { loadSuppliers } from "../../lib/suppliers";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const toDMY = (day) => String(day || "").split("-").reverse().join("-");
const toYMD = (dmy) => (/^\d{2}-\d{2}-\d{4}$/.test(dmy || "") ? dmy.split("-").reverse().join("-") : "");
export const PAY_MODES = [
  ["cash", "💵 Cash"],
  ["upi", "📱 UPI"],
  ["bank", "🏦 Bank"],
];

/**
 * Shop screen -> Suppliers -> 🧾 Supplier dues: stock bought on credit from a supplier ("bill") and
 * payments to them. Shows what the shop owes each supplier. Writing needs "Add stock" or "My products - Edit".
 */
export default function SupplierDues({ shop }) {
  const { t } = useLang();
  const canWrite = shopCan(shop, "stock:add") || shopCan(shop, "products:edit");
  const [sups, setSups] = useState(null);
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(""); // supplier id
  const [form, setForm] = useState(""); // "bill" | "payment"

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([loadSuppliers(shop.id).catch(() => []), loadSupplierDues(shop.id).catch(() => [])]);
    setSups(s.filter((x) => x.active !== false));
    setRows(d);
  }, [shop.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (sups === null) return <ActivityIndicator color={COLORS.green} />;
  const owed = duesBySupplier(rows);
  const total = Object.values(owed).reduce((a, v) => a + Math.max(0, v), 0);
  const sup = sups.find((x) => x.id === open);
  return (
    <View style={styles.card} nativeID="supplier-dues">
      <Text style={styles.h2}>🧾 {t("Supplier dues")}</Text>
      <Text style={styles.muted}>{t("Stock bought on credit and payments to your suppliers. Shows how much you owe each one.")}</Text>
      <Text style={styles.big} nativeID="dues-total">
        {t("You owe")}: {rs(total)}
      </Text>
      {sups.length === 0 ? <Text style={styles.muted}>{t("Add a supplier above first.")}</Text> : null}
      {sups.map((x) => (
        <View key={x.id}>
          <Pressable nativeID={`due-row-${x.id}`} onPress={() => { setOpen(open === x.id ? "" : x.id); setForm(""); }} style={styles.row}>
            <Text style={[styles.name, { flex: 1 }]}>{x.name}</Text>
            <Text style={[styles.amt, !(owed[x.id] > 0) && { color: COLORS.green }]}>{owed[x.id] > 0 ? rs(owed[x.id]) : `✓ ${t("Nothing due")}`}</Text>
          </Pressable>
          {open === x.id ? (
            <View style={styles.detail} nativeID={`due-detail-${x.id}`}>
              {canWrite ? (
                <View style={styles.chips}>
                  <Pressable nativeID="due-bill" onPress={() => setForm("bill")} style={[styles.btn, form === "bill" && styles.btnOn]}>
                    <Text style={[styles.btnText, form === "bill" && { color: "#fff" }]}>📥 {t("Bill on credit")}</Text>
                  </Pressable>
                  <Pressable nativeID="due-pay" onPress={() => setForm("payment")} style={[styles.btn, form === "payment" && styles.btnOn]}>
                    <Text style={[styles.btnText, form === "payment" && { color: "#fff" }]}>💰 {t("Pay supplier")}</Text>
                  </Pressable>
                </View>
              ) : null}
              {form ? <DueForm shop={shop} sup={sup} type={form} owed={owed[x.id] || 0} t={t} onDone={(saved) => { setForm(""); if (saved) load(); }} /> : null}
              {rows
                .filter((r) => r.supplierId === x.id)
                .slice(0, 30)
                .map((r) => (
                  <View key={r.id} style={styles.entry}>
                    <Text style={{ flex: 1 }}>
                      {toDMY(r.day)} · {r.type === "bill" ? t("Bill on credit") : r.type === "return" ? `↩️ ${t("Returned goods")}` : t("Paid")}
                      {r.billNo ? ` ${r.billNo}` : ""}
                      {r.mode ? ` · ${t((PAY_MODES.find(([k]) => k === r.mode) || [0, r.mode])[1])}` : ""}
                      {r.note ? ` · ${r.note}` : ""}
                    </Text>
                    <Text style={{ fontWeight: "800", color: r.type === "bill" ? COLORS.danger : COLORS.green }}>
                      {r.type === "bill" ? "+" : "−"}
                      {rs(r.amount)}
                    </Text>
                  </View>
                ))}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function DueForm({ shop, sup, type, owed, t, onDone }) {
  const [amount, setAmount] = useState(type === "payment" && owed > 0 ? String(owed) : "");
  const [billNo, setBillNo] = useState("");
  const [mode, setMode] = useState("cash");
  const [note, setNote] = useState("");
  const [day, setDay] = useState(toDMY(ymd()));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!(Number(amount) > 0)) return showAlert(t("Amount"), t("Type the amount."));
    if (!toYMD(day)) return showAlert(t("Date"), t("Choose the date."));
    setBusy(true);
    try {
      await addSupplierDue(shop.id, { supplierId: sup.id, supplierName: sup.name, type, amount, billNo, mode: type === "payment" ? mode : "", note, day: toYMD(day) }, shop.team?.name || "");
      onDone(true);
    } catch (e) {
      showAlert(t("Could not save"), t(e.message));
      setBusy(false);
    }
  };
  return (
    <View style={styles.form} nativeID={`due-form-${type}`}>
      <View style={styles.chips}>
        <TextInput nativeID="df-amount" value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ""))} placeholder={`${t("Amount")} ₹`} keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { width: 140 }]} />
        <DateField nativeID="df-day" value={day} onChange={setDay} inputStyle={[styles.input, { width: 130 }]} />
        {type === "bill" ? <TextInput nativeID="df-billno" value={billNo} onChangeText={setBillNo} placeholder={t("Supplier bill no. (optional)")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 150 }]} /> : null}
      </View>
      {type === "payment" ? (
        <View style={styles.chips}>
          {PAY_MODES.map(([k, l]) => (
            <Pressable key={k} nativeID={`df-mode-${k}`} onPress={() => setMode(k)} style={[styles.chip, mode === k && styles.chipOn]}>
              <Text style={[styles.chipText, mode === k && { color: "#fff" }]}>{t(l)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <TextInput nativeID="df-note" value={note} onChangeText={setNote} placeholder={t("Note (optional)")} placeholderTextColor="#9AA096" maxLength={120} style={styles.input} />
      <View style={styles.chips}>
        <Pressable nativeID="df-save" disabled={busy} onPress={save} style={[styles.btn, styles.btnSolid, busy && { opacity: 0.6 }]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>{busy ? t("Please wait...") : t("Save")}</Text>
        </Pressable>
        <Pressable onPress={() => onDone(false)} style={styles.btn}>
          <Text style={styles.btnText}>{t("Cancel")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8, marginTop: 12 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  big: { fontSize: 18, fontWeight: "900", color: COLORS.danger },
  muted: { fontSize: 13, color: COLORS.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F0ECE2" },
  name: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  amt: { fontSize: 15, fontWeight: "900", color: COLORS.danger },
  detail: { gap: 8, paddingVertical: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: COLORS.text, backgroundColor: "#fff" },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  btnOn: { backgroundColor: COLORS.green },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnText: { fontWeight: "800", color: COLORS.green },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "700", color: COLORS.text },
  form: { gap: 8, backgroundColor: COLORS.cream, borderRadius: 10, padding: 10 },
  entry: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#F0ECE2" },
});
