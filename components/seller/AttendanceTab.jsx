import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { shopCan } from "../../lib/roles";
import { loadAttendance, loadExpenses, loadWorkers, monthPay, saveAttendance, saveExpense, saveWorker, ymd } from "../../lib/shopBooks";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const MARKS = [
  ["p", "✅", "Present"],
  ["h", "🌓", "Half day"],
  ["a", "❌", "Absent"],
];

function monthOf(back) {
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth() + back, 1);
  const b = new Date(now.getFullYear(), now.getMonth() + back + 1, 1);
  return [ymd(a), ymd(b), a.toLocaleDateString("en-IN", { month: "long", year: "numeric" })];
}

/**
 * Shop screen -> Settings -> 🗓 Staff attendance ("Sales & bills" to see, "Add expenses" to change):
 * the shop's workers (with or without a login) and their monthly salary, mark each day present / half / absent,
 * see the month's days and pay, and "Pay salary" saves it as a Salary expense (Expenses & profit).
 */
export default function AttendanceTab({ shop }) {
  const { t } = useLang();
  const canEdit = shopCan(shop, "sales:add");
  const [back, setBack] = useState(0);
  const [day, setDay] = useState(ymd());
  const [workers, setWorkers] = useState(null);
  const [att, setAtt] = useState({});
  const [paid, setPaid] = useState([]); // this month's salary expenses
  const [form, setForm] = useState(null); // worker being added / changed
  const [busy, setBusy] = useState("");
  const [fromDay, toDay, label] = monthOf(back);
  const payTo = monthOf(back + 2)[0]; // a month's salary is often paid early next month

  const load = useCallback(async () => {
    const [w, a, e] = await Promise.all([loadWorkers(shop.id).catch(() => []), loadAttendance(shop.id, fromDay, toDay).catch(() => ({})), loadExpenses(shop.id, fromDay, payTo).catch(() => [])]);
    setWorkers(w);
    setAtt(a);
    setPaid(e.filter((x) => x.kind === "salary" && x.active !== false));
  }, [shop.id, fromDay, toDay, payTo]);
  useEffect(() => {
    load();
  }, [load]);

  const live = (workers || []).filter((w) => w.active !== false);
  const marks = att[day] || {};

  const mark = async (w, m) => {
    const next = { ...marks, [w.id]: marks[w.id] === m ? "" : m };
    if (!next[w.id]) delete next[w.id];
    setAtt((x) => ({ ...x, [day]: next }));
    try {
      await saveAttendance(shop.id, day, next, shop.team?.name || "");
    } catch (e) {
      showAlert(t("Could not save"), e.message);
      load();
    }
  };
  const allPresent = async () => {
    const next = { ...marks };
    live.forEach((w) => (next[w.id] ||= "p"));
    setAtt((x) => ({ ...x, [day]: next }));
    await saveAttendance(shop.id, day, next, shop.team?.name || "").catch((e) => showAlert(t("Could not save"), e.message));
  };
  const pay = async (w, amount) => {
    setBusy(w.id);
    try {
      await saveExpense(shop.id, { kind: "salary", amount, note: `${t("Salary")} - ${w.name} - ${label}`.slice(0, 120), day: ymd() }, shop.team?.name || "");
      await load();
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy("");
    }
  };

  if (workers === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  const days = Array.from({ length: 7 }, (_, i) => ymd(new Date(Date.now() - i * 86400000)));

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>🗓 {t("Staff attendance")}</Text>
        <Text style={styles.muted}>{t("Mark your staff present or absent each day. See the month's days and pay, and pay the salary.")}</Text>
        {canEdit ? (
          <Pressable nativeID="att-add" onPress={() => setForm({ name: "", phone: "", salary: "" })} style={[styles.btn, styles.btnSolid, { alignSelf: "flex-start" }]}>
            <Text style={[styles.btnText, { color: "#fff" }]}>➕ {t("Add staff")}</Text>
          </Pressable>
        ) : null}
        {form ? <WorkerForm shop={shop} w={form} t={t} onDone={(saved) => { setForm(null); if (saved) load(); }} /> : null}
        {live.length === 0 && !form ? <Text style={styles.muted}>{t("No staff yet. Tap Add staff.")}</Text> : null}
      </View>

      {live.length ? (
        <View style={styles.card} nativeID="att-day">
          <Text style={styles.h3}>📅 {t("Mark attendance")}</Text>
          <View style={styles.row}>
            {days.map((d, i) => (
              <Pressable key={d} nativeID={`att-d${i}`} onPress={() => setDay(d)} style={[styles.chip, day === d && styles.chipOn]}>
                <Text style={[styles.chipText, day === d && { color: "#fff" }]}>{i === 0 ? t("Today") : i === 1 ? t("Yesterday") : d.slice(8) + "/" + d.slice(5, 7)}</Text>
              </Pressable>
            ))}
          </View>
          {canEdit ? (
            <Pressable nativeID="att-all" onPress={allPresent} style={[styles.btn, { alignSelf: "flex-start" }]}>
              <Text style={styles.btnText}>✅ {t("Everyone present")}</Text>
            </Pressable>
          ) : null}
          {live.map((w) => (
            <View key={w.id} style={styles.entry} nativeID={`att-w-${w.id}`}>
              <Text style={[styles.name, { flex: 1 }]}>{w.name}</Text>
              {MARKS.map(([k, e, l]) => (
                <Pressable key={k} nativeID={`att-${k}-${w.id}`} disabled={!canEdit} onPress={() => mark(w, k)} style={[styles.chip, marks[w.id] === k && (k === "a" ? styles.chipBad : styles.chipOn)]}>
                  <Text style={[styles.chipText, marks[w.id] === k && { color: "#fff" }]}>
                    {e} {t(l)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ) : null}

      {live.length ? (
        <View style={styles.card} nativeID="att-month">
          <View style={styles.row}>
            {[[0, t("This month")], [-1, t("Last month")]].map(([k, l]) => (
              <Pressable key={k} nativeID={`att-m${k}`} onPress={() => setBack(k)} style={[styles.chip, back === k && styles.chipOn]}>
                <Text style={[styles.chipText, back === k && { color: "#fff" }]}>{l}</Text>
              </Pressable>
            ))}
            <Text style={styles.muted}>{label}</Text>
          </View>
          {live.map((w) => (
            <PayRow key={w.id} w={w} sum={monthPay(w, att, fromDay, toDay)} paid={paid.filter((e) => String(e.note).endsWith(` - ${w.name} - ${label}`)).reduce((a, e) => a + (Number(e.amount) || 0), 0)} canEdit={canEdit} busy={busy === w.id} onPay={pay} onEdit={() => setForm(w)} t={t} />
          ))}
          <Text style={styles.muted}>{t("Pay = salary − absent days × (salary ÷ days in the month). A half day is half absent. Days not marked count as present.")}</Text>
        </View>
      ) : null}
    </View>
  );
}

function PayRow({ w, sum, paid, canEdit, busy, onPay, onEdit, t }) {
  const [amt, setAmt] = useState(String(sum.pay));
  useEffect(() => setAmt(String(Math.max(0, sum.pay - paid))), [sum.pay, paid]);
  return (
    <View style={styles.payRow} nativeID={`att-pay-${w.id}`}>
      <View style={{ flex: 1, minWidth: 200 }}>
        <Text style={styles.name}>
          {w.name} · {t("Salary")} {rs(w.salary)}
        </Text>
        <Text style={styles.muted} nativeID={`att-sum-${w.id}`}>
          ✅ {sum.p} · 🌓 {sum.h} · ❌ {sum.a}
          {sum.none ? ` · ${t("not marked")} ${sum.none}` : ""} → {t("Pay")} {rs(sum.pay)}
          {paid ? ` · ${t("Paid")} ${rs(paid)}` : ""}
        </Text>
      </View>
      {canEdit ? (
        <>
          <TextInput nativeID={`att-amt-${w.id}`} value={amt} onChangeText={(v) => setAmt(v.replace(/[^\d.]/g, "").slice(0, 9))} keyboardType="numeric" style={[styles.input, { width: 100 }]} />
          <Pressable nativeID={`att-paybtn-${w.id}`} disabled={busy || !(Number(amt) > 0)} onPress={() => onPay(w, Number(amt))} style={[styles.btn, styles.btnSolid, (busy || !(Number(amt) > 0)) && { opacity: 0.5 }]}>
            <Text style={[styles.btnText, { color: "#fff" }]}>💰 {t("Pay salary")}</Text>
          </Pressable>
          <Pressable nativeID={`att-edit-${w.id}`} onPress={onEdit}>
            <Text style={styles.link}>✏️</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

function WorkerForm({ shop, w, t, onDone }) {
  const [f, setF] = useState({ ...w, salary: w.salary ? String(w.salary) : "" });
  const [busy, setBusy] = useState(false);
  const save = async (active = true) => {
    setBusy(true);
    try {
      await saveWorker(shop.id, { ...f, active });
      onDone(true);
    } catch (e) {
      showAlert(t("Could not save"), t(e.message));
      setBusy(false);
    }
  };
  return (
    <View style={styles.form} nativeID="att-form">
      <TextInput nativeID="wf-name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} maxLength={60} placeholder={t("Name")} placeholderTextColor="#9AA096" style={styles.input} />
      <TextInput nativeID="wf-phone" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v.replace(/\D/g, "").slice(0, 10) })} keyboardType="phone-pad" placeholder={t("Mobile number (optional)")} placeholderTextColor="#9AA096" style={styles.input} />
      <TextInput nativeID="wf-salary" value={f.salary} onChangeText={(v) => setF({ ...f, salary: v.replace(/[^\d.]/g, "").slice(0, 9) })} keyboardType="numeric" placeholder={t("Salary a month ₹")} placeholderTextColor="#9AA096" style={styles.input} />
      <View style={styles.row}>
        <Pressable nativeID="wf-save" disabled={busy} onPress={() => save(true)} style={[styles.btn, styles.btnSolid]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>{t("Save")}</Text>
        </Pressable>
        <Pressable onPress={() => onDone(false)} style={styles.btn}>
          <Text style={styles.btnText}>{t("Cancel")}</Text>
        </Pressable>
        {w.id ? (
          <Pressable nativeID="wf-remove" disabled={busy} onPress={() => save(false)}>
            <Text style={[styles.link, { color: COLORS.danger }]}>🗑 {t("Remove")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13 },
  name: { fontWeight: "800", color: COLORS.text },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
  link: { color: COLORS.green, fontWeight: "800", paddingHorizontal: 6 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipBad: { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
  chipText: { fontWeight: "800", color: COLORS.text },
  entry: { flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap", paddingVertical: 7, borderTopWidth: 1, borderTopColor: COLORS.border },
  payRow: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap", paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  form: { gap: 8, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 10 },
});
