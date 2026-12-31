import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DateField from "../DateField";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { fetchBills } from "../../lib/bills";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { shopCan } from "../../lib/roles";
import { EXPENSE_KINDS, expenseLabel, latestRates, loadCreditBook, loadCreditMonth, loadExpenses, loadStockIns, saveExpense, setExpenseActive, ymd } from "../../lib/shopBooks";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const sum = (list, k = "total") => list.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const toDMY = (day) => day.split("-").reverse().join("-");
const toYMD = (dmy) => (/^\d{2}-\d{2}-\d{4}$/.test(dmy || "") ? dmy.split("-").reverse().join("-") : "");

/** [fromIso, toIso, fromDay, toDay, label] of this month (0) or last month (-1). */
function monthOf(back) {
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth() + back, 1);
  const b = new Date(now.getFullYear(), now.getMonth() + back + 1, 1);
  return [a.toISOString(), b.toISOString(), ymd(a), ymd(b), a.toLocaleDateString("en-IN", { month: "long", year: "numeric" })];
}

/**
 * Shop screen -> Reports -> 💸 Expenses & profit (the "Sales & bills" tick; adding expenses needs "sales:add"):
 * this month's sales − stock bought (Add stock buy rates) − expenses (rent, EB, salary, other) = profit,
 * the credit book (given, paid, balance), profit by product, and the expense list.
 */
export default function ProfitTab({ shop, orders }) {
  const { t } = useLang();
  const canAdd = shopCan(shop, "sales:add");
  const canOrders = shopCan(shop, "orders");
  const canCredit = shopCan(shop, "billing");
  const [back, setBack] = useState(0);
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [from, to, fromDay, toDay, label] = monthOf(back);

  const load = useCallback(async () => {
    setData(null);
    const year = new Date(Date.now() - 365 * 86400000).toISOString();
    const safe = (p) => p.catch(() => null);
    const [bills, ins, rateIns, exps, credit, book] = await Promise.all([
      safe(fetchBills(shop.id, from, to)),
      safe(loadStockIns(shop.id, from, to)),
      safe(loadStockIns(shop.id, year)),
      safe(loadExpenses(shop.id, fromDay, toDay)),
      canCredit ? safe(loadCreditMonth(shop.id, from, to)) : null,
      canCredit ? safe(loadCreditBook(shop.id)) : null,
    ]);
    setData({ bills: (bills || []).filter((b) => b.status !== "void"), ins: ins || [], rates: latestRates(rateIns || []), exps: exps || [], credit, book, failed: !bills || !ins || !exps });
  }, [shop.id, from, to, fromDay, toDay, canCredit]);
  useEffect(() => {
    load();
  }, [load]);

  const online = canOrders ? (orders || []).filter((o) => o.status === "Delivered" && o.createdAt >= from && o.createdAt < to) : [];

  const header = (
    <View style={styles.card}>
      <Text style={styles.h2}>💸 {t("Expenses & profit")}</Text>
      <View style={styles.row}>
        {[[0, t("This month")], [-1, t("Last month")]].map(([k, l]) => (
          <Pressable key={k} nativeID={`profit-m${k}`} onPress={() => setBack(k)} style={[styles.chip, back === k && styles.chipOn]}>
            <Text style={[styles.chipText, back === k && { color: "#fff" }]}>{l}</Text>
          </Pressable>
        ))}
        <Text style={styles.muted}>{label}</Text>
      </View>
    </View>
  );
  if (!data) return <View style={{ gap: 12 }}>{header}<ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} /></View>;

  const live = data.exps.filter((e) => e.active !== false);
  const billSales = sum(data.bills);
  const onlineSales = sum(online);
  const sales = billSales + onlineSales;
  const bought = sum(data.ins);
  const byKind = EXPENSE_KINDS.map(([k]) => [k, sum(live.filter((e) => e.kind === k), "amount")]);
  const spent = sum(live, "amount");
  const profit = sales - bought - spent;

  // profit by product (counter bills + delivered online orders) at the last buy rate
  const per = {};
  const addItem = (it) => {
    const id = it.listingId || it.id || "";
    const key = id || it.name;
    const p = (per[key] ||= { name: it.name, unit: it.unit || "", qty: 0, sales: 0, rate: data.rates[id] });
    const q = Number(it.qty) || 0;
    p.qty += q;
    p.sales += q * (Number(it.price) || 0);
  };
  data.bills.forEach((b) => (b.items || []).forEach(addItem));
  online.forEach((o) => {
    try {
      (typeof o.items === "string" ? JSON.parse(o.items) : o.items || []).forEach(addItem);
    } catch {
      // old order without items
    }
  });
  const products = Object.values(per)
    .map((p) => ({ ...p, cost: p.rate ? p.rate * p.qty : null, gain: p.rate ? p.sales - p.rate * p.qty : null }))
    .sort((a, b) => (b.gain ?? -1e12) - (a.gain ?? -1e12) || b.sales - a.sales)
    .slice(0, 40);

  const cr = data.credit || [];
  const given = sum(cr.filter((e) => e.type === "credit"), "amount") - sum(cr.filter((e) => e.type === "void"), "amount");
  const paid = sum(cr.filter((e) => e.type === "payment"), "amount");
  const balance = (data.book || []).reduce((s, c) => s + Math.max(0, c.balance), 0);

  const Line = ({ id, l, v, bold, minus, color }) => (
    <View style={[styles.line, bold && styles.lineBold]} nativeID={id}>
      <Text style={[styles.lineText, bold && { fontWeight: "900" }]}>{l}</Text>
      <Text style={[styles.lineText, { fontWeight: bold ? "900" : "700", color: color || COLORS.text }]}>
        {minus ? "− " : ""}
        {rs(v)}
      </Text>
    </View>
  );

  return (
    <View style={{ gap: 12 }}>
      {header}
      {data.failed ? <Text style={styles.warn}>⚠️ {t("Some numbers could not be loaded. Please check the internet and open this page again.")}</Text> : null}

      <View style={styles.card} nativeID="profit-sum">
        <Line id="p-sales" l={`🧾 ${t("Sales")}${canOrders ? ` (${t("counter")} ${rs(billSales)} + ${t("online")} ${rs(onlineSales)})` : ""}`} v={sales} />
        <Line id="p-bought" l={`📦 ${t("Stock bought (buy rate)")}`} v={bought} minus />
        {byKind.map(([k, v]) => (
          <Line key={k} id={`p-${k}`} l={t(expenseLabel(k))} v={v} minus />
        ))}
        <Line id="p-profit" l={profit >= 0 ? `✅ ${t("Profit")}` : `⚠️ ${t("Loss")}`} v={Math.abs(profit)} bold color={profit >= 0 ? COLORS.green : COLORS.danger} />
        <Text style={styles.muted}>{t("Sales include credit bills. Stock bought = Add stock entries with a buy rate this month.")}</Text>
      </View>

      {canCredit ? (
        <View style={styles.card} nativeID="profit-credit">
          <Text style={styles.h3}>📒 {t("Credit book")}</Text>
          <Line id="c-given" l={t("Credit given this month")} v={given} />
          <Line id="c-paid" l={t("Paid back this month")} v={paid} color={COLORS.green} />
          <Line id="c-balance" l={t("Balance to collect (all customers)")} v={balance} bold color={COLORS.danger} />
        </View>
      ) : null}

      <View style={styles.card} nativeID="profit-expenses">
        <View style={styles.rowBetween}>
          <Text style={styles.h3}>🧾 {t("Expenses")} · {rs(spent)}</Text>
          {canAdd ? (
            <Pressable nativeID="exp-add" onPress={() => setAdding(true)} style={[styles.btn, styles.btnSolid]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>➕ {t("Add expense")}</Text>
            </Pressable>
          ) : null}
        </View>
        {adding ? <ExpenseForm shop={shop} t={t} onDone={(saved) => { setAdding(false); if (saved) load(); }} /> : null}
        {live.length === 0 ? <Text style={styles.muted}>{t("No expenses this month.")}</Text> : null}
        {data.exps
          .filter((e) => showRemoved || e.active !== false)
          .map((e) => (
            <View key={e.id} nativeID={`exp-${e.id}`} style={[styles.entry, e.active === false && { opacity: 0.5 }]}>
              <Text style={{ flex: 1 }}>
                {toDMY(e.day)} · {t(expenseLabel(e.kind))}
                {e.note ? ` · ${e.note}` : ""}
                {e.active === false ? ` · ${t("Removed")}` : ""}
              </Text>
              <Text style={{ fontWeight: "800" }}>{rs(e.amount)}</Text>
              {canAdd ? (
                <Pressable
                  nativeID={`exp-toggle-${e.id}`}
                  onPress={() =>
                    setExpenseActive(shop.id, e.id, e.active === false)
                      .then(load)
                      .catch((err) => showAlert(t("Could not save"), err.message))
                  }
                >
                  <Text style={styles.link}>{e.active === false ? t("Restore") : "🗑"}</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        {data.exps.some((e) => e.active === false) ? (
          <Pressable onPress={() => setShowRemoved(!showRemoved)}>
            <Text style={styles.link}>{showRemoved ? t("Hide removed") : t("Show removed")}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.card} nativeID="profit-products">
        <Text style={styles.h3}>📊 {t("Profit by product")}</Text>
        <Text style={styles.muted}>{t("Sold this month × (selling price − last buy rate). Add the buy rate in Add stock to see a product here.")}</Text>
        {products.length === 0 ? <Text style={styles.muted}>{t("Nothing sold yet.")}</Text> : null}
        {products.map((p) => (
          <View key={p.name + p.unit} style={styles.entry}>
            <Text style={{ flex: 1 }}>
              {p.name} <Text style={styles.muted}>{p.unit}</Text>
              <Text style={styles.muted}>
                {" "}
                · {t("Sold")} {Math.round(p.qty * 1000) / 1000} · {rs(p.sales)}
                {p.rate ? ` · ${t("Buy")} ${rs(p.rate)}` : ""}
              </Text>
            </Text>
            <Text style={{ fontWeight: "800", color: p.gain === null ? COLORS.muted : p.gain >= 0 ? COLORS.green : COLORS.danger }}>{p.gain === null ? t("No buy rate") : rs(p.gain)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function ExpenseForm({ shop, t, onDone }) {
  const [kind, setKind] = useState("rent");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(toDMY(ymd()));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await saveExpense(shop.id, { kind, amount, day: toYMD(day), note }, shop.team?.name || "");
      onDone(true);
    } catch (e) {
      showAlert(t("Could not save"), t(e.message));
      setBusy(false);
    }
  };
  return (
    <View style={styles.form} nativeID="exp-form">
      <View style={styles.row}>
        {EXPENSE_KINDS.map(([k, l]) => (
          <Pressable key={k} nativeID={`exp-kind-${k}`} onPress={() => setKind(k)} style={[styles.chip, kind === k && styles.chipOn]}>
            <Text style={[styles.chipText, kind === k && { color: "#fff" }]}>{t(l)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <TextInput nativeID="exp-amount" value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ""))} placeholder={`${t("Amount")} ₹`} keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { width: 140 }]} />
        <DateField nativeID="exp-day" value={day} onChange={setDay} inputStyle={[styles.input, { width: 130 }]} />
      </View>
      <TextInput
        nativeID="exp-note"
        value={note}
        onChangeText={setNote}
        placeholder={kind === "other" ? t("What is it for? (e.g. Transport)") : kind === "salary" ? t("Whose salary? (optional)") : t("Note (optional)")}
        placeholderTextColor="#9AA096"
        maxLength={120}
        style={styles.input}
      />
      <View style={styles.row}>
        <Pressable nativeID="exp-save" disabled={busy} onPress={save} style={[styles.btn, styles.btnSolid, busy && { opacity: 0.6 }]}>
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
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  h3: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  muted: { fontSize: 12, color: COLORS.muted },
  warn: { fontSize: 13, color: COLORS.danger, fontWeight: "700" },
  link: { fontSize: 13, fontWeight: "800", color: COLORS.terracotta, paddingHorizontal: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  rowBetween: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 5 },
  lineBold: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 9, marginTop: 4 },
  lineText: { fontSize: 15, color: COLORS.text, flexShrink: 1 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: COLORS.text, backgroundColor: "#fff" },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnText: { fontWeight: "800", color: COLORS.green },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "700", color: COLORS.text },
  form: { gap: 8, backgroundColor: COLORS.cream, borderRadius: 10, padding: 10 },
  entry: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#F0ECE2" },
});
