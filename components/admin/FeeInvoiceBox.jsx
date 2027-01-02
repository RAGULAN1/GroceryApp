import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { gstinNow } from "../../lib/gstMode";
import { SHOP_PLANS, niceDate, planOf, setShopPlan, todayYmd } from "../../lib/shops";
import { useStoreSettings } from "../../lib/storeSettings";
import { feeInvoiceHtml, feeTax, loadFeeInvoices, periodEnd, saveFeeInvoice } from "../../lib/feeInvoices";

const GREEN = "#1A2E1A";
const SAC_KEY = "kv_fee_sac";
const rs = (v) => `₹${(Math.round((Number(v) || 0) * 100) / 100).toLocaleString("en-IN")}`;
const addDay = (day) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const okDay = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(new Date(`${x}T00:00:00`).getTime());

/** Admin -> Shops -> pack box -> 🧾 Fee invoice: make, print and list the GST tax invoices for a shop's pack fee. */
export default function FeeInvoiceBox({ shop, onPaid }) {
  const kv = useStoreSettings();
  const pack = SHOP_PLANS[planOf(shop)] || SHOP_PLANS.full;
  const today = todayYmd();
  const firstDay = shop.planPaidUntil && shop.planPaidUntil >= today ? addDay(shop.planPaidUntil) : today;
  const [months, setMonths] = useState(1);
  const [from, setFrom] = useState(firstDay);
  const [amount, setAmount] = useState(String(pack.fee || ""));
  const [item, setItem] = useState("");
  const [sac, setSac] = useState(() => (Platform.OS === "web" && typeof localStorage !== "undefined" ? localStorage.getItem(SAC_KEY) || "" : ""));
  const [markPaid, setMarkPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(null);
  const [error, setError] = useState("");

  const to = okDay(from) ? periodEnd(from, months) : "";
  const label = `${pack.label} - ${months === 12 ? "1 year" : "1 month"}${to ? ` (${niceDate(from)} to ${niceDate(to)})` : ""}`;
  const tax = feeTax(Number(amount) || 0, gstinNow(shop), kv.gstin);

  const load = useCallback(() => {
    loadFeeInvoices(shop.id).then(setList, (e) => setError(e.message));
  }, [shop.id]);
  useEffect(load, [load]);

  const pick = (m) => {
    setMonths(m);
    setAmount(String((m === 12 ? pack.yearFee : pack.fee) || ""));
  };
  const print = (inv) => {
    if (Platform.OS !== "web") return showAlert("Open on a computer", "Printing works in the web browser.");
    const w = window.open("", "_blank");
    if (!w) return showAlert("Could not open", "Please allow pop-ups for this site, then try again.");
    w.document.write(feeInvoiceHtml(inv, kv));
    w.document.close();
  };
  const make = async () => {
    const taxable = Number(amount);
    if (!(taxable > 0)) return showAlert("Amount needed", "Type the fee before GST.");
    if (!okDay(from)) return showAlert("Check the date", "Period start must be like 2027-01-01.");
    if (!kv.gstin) return showAlert("GSTIN missing", "Add Kadai Veedhi's GSTIN in Admin → Settings first.");
    setBusy(true);
    try {
      if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(SAC_KEY, sac.trim());
      const inv = await saveFeeInvoice({ date: today, shop, item: item.trim() || label, sac: sac.trim(), from, to, taxable, kvGstin: kv.gstin });
      setList((l) => [inv, ...(l || [])]);
      if (markPaid && planOf(shop) !== "trial" && to > (shop.planPaidUntil || "")) {
        try {
          onPaid(await setShopPlan(shop.id, { planPaidUntil: to }));
          setFrom(addDay(to)); // the next invoice starts after the new paid-till date
        } catch (e) {
          showAlert("Invoice saved, paid date not changed", e.message);
        }
      }
      print(inv);
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View nativeID={`inv-box-${shop.id}`} style={styles.box}>
      <Text style={styles.title}>🧾 Pack fee GST invoice</Text>
      <View style={styles.row}>
        {[[1, `1 month ${rs(pack.fee)}`], [12, `1 year ${rs(pack.yearFee)}`]].map(([m, t]) => (
          <Pressable key={m} nativeID={`inv-m-${m}`} onPress={() => pick(m)} style={[styles.chip, months === m && styles.chipOn]}>
            <Text style={[styles.chipText, months === m && { color: "#fff" }]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <Field id="inv-from" label="Period from (YYYY-MM-DD)" value={from} onChange={setFrom} />
        <Field id="inv-amount" label="Fee before GST (₹)" value={amount} onChange={(v) => setAmount(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" />
        <Field id="inv-sac" label="SAC code (optional)" value={sac} onChange={setSac} />
      </View>
      <Field id="inv-item" label="Description" value={item} onChange={setItem} placeholder={label} wide />
      <Text nativeID="inv-tax" style={styles.tax}>
        {`Taxable ${rs(tax.taxable)} + ${tax.intra ? `CGST 9% ${rs(tax.cgst)} + SGST 9% ${rs(tax.sgst)}` : `IGST 18% ${rs(tax.igst)}`} = ${rs(tax.total)} · Place of supply ${tax.placeOfSupply}`}
      </Text>
      {planOf(shop) !== "trial" ? (
        <Pressable nativeID="inv-mark-paid" onPress={() => setMarkPaid((x) => !x)} style={styles.row}>
          <Text style={styles.small}>{markPaid ? "☑" : "☐"} Also mark paid till {to ? niceDate(to) : "-"}</Text>
        </Pressable>
      ) : null}
      <Pressable nativeID="inv-save" disabled={busy} onPress={make} style={[styles.btn, busy && { opacity: 0.6 }]}>
        {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.btnText}>Save &amp; print invoice</Text>}
      </Pressable>
      <Text style={styles.small}>Ask the GST helpline (1800-103-4786) for the right SAC code. Invoices are never changed or deleted.</Text>
      {error ? <Text style={[styles.small, { color: "#B3261E" }]}>{error}</Text> : null}
      {list === null && !error ? <ActivityIndicator color={GREEN} /> : null}
      {(list || []).map((x) => (
        <View key={x.id} nativeID={`inv-row-${x.id}`} style={styles.invRow}>
          <Text style={styles.invText}>{`${x.no} · ${niceDate(x.date)} · ${rs(x.total)}`}</Text>
          <Pressable nativeID={`inv-print-${x.id}`} onPress={() => print(x)} hitSlop={6}>
            <Text style={styles.link}>Print</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function Field({ id, label, value, onChange, placeholder, keyboardType, wide }) {
  return (
    <View style={wide ? styles.wide : styles.field}>
      <Text style={styles.small}>{label}</Text>
      <TextInput nativeID={id} value={value} onChangeText={onChange} placeholder={placeholder} keyboardType={keyboardType} style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 8, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: "#ddd", backgroundColor: "#FAF7F2", gap: 6 },
  title: { fontWeight: "700", color: GREEN },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-end" },
  chip: { borderWidth: 1, borderColor: "#ccc", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#fff" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { color: GREEN, fontSize: 13 },
  field: { flexGrow: 1, flexBasis: 150 },
  wide: { width: "100%" },
  input: { borderWidth: 1, borderColor: "#ccc", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#fff" },
  tax: { color: GREEN, fontWeight: "600" },
  small: { fontSize: 12, color: "#555" },
  btn: { backgroundColor: GREEN, borderRadius: 8, paddingVertical: 9, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "700" },
  invRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, borderTopWidth: 1, borderTopColor: "#eee" },
  invText: { color: GREEN },
  link: { color: "#C4622D", fontWeight: "700" },
});
