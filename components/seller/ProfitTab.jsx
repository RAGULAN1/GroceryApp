import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DateField from "../DateField";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { fetchBills } from "../../lib/bills";
import { gstinOn } from "../../lib/gstMode";
import { gstMonth, gstOfBill } from "../../lib/gstReport";
import { exportCsv } from "../../lib/exportReport";
import { whatsappLink } from "../../lib/orderText";
import { linesOf } from "../../lib/comboLines";
import { useLang } from "../../lib/i18n";
import { formatPrice, parsePrice } from "../../lib/price";
import { shopCan } from "../../lib/roles";
import { EXPENSE_KINDS, duesBySupplier, expenseLabel, latestRates, loadCreditBook, loadCreditMonth, loadExpenses, loadStockIns, loadStockOuts, loadSupplierDues, saveExpense, setExpenseActive, stockOutLabel, ymd } from "../../lib/shopBooks";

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
export default function ProfitTab({ shop, orders, startBack = 0 }) {
  const { t } = useLang();
  const canAdd = shopCan(shop, "sales:add");
  const canOrders = shopCan(shop, "orders");
  const canCredit = shopCan(shop, "billing");
  const [back, setBack] = useState(startBack);
  const canDues = shopCan(shop, "products") || shopCan(shop, "sales");
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [from, to, fromDay, toDay, label] = monthOf(back);

  const load = useCallback(async () => {
    setData(null);
    const year = new Date(Date.now() - 365 * 86400000).toISOString();
    const safe = (p) => p.catch(() => null);
    const [bills, ins, rateIns, exps, credit, book, dues, outs] = await Promise.all([
      safe(fetchBills(shop.id, from, to)),
      safe(loadStockIns(shop.id, from, to)),
      safe(loadStockIns(shop.id, year)),
      safe(loadExpenses(shop.id, fromDay, toDay)),
      canCredit ? safe(loadCreditMonth(shop.id, from, to)) : null,
      canCredit ? safe(loadCreditBook(shop.id)) : null,
      canDues ? safe(loadSupplierDues(shop.id)) : null,
      safe(loadStockOuts(shop.id, from, to)),
    ]);
    setData({ bills: (bills || []).filter((b) => b.status !== "void"), ins: ins || [], rates: latestRates(rateIns || []), exps: exps || [], credit, book, dues, outs: outs || [], failed: !bills || !ins || !exps });
  }, [shop.id, from, to, fromDay, toDay, canCredit, canDues]);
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
  // Stock out: damaged / expired / lost = a loss; goods returned to a supplier come off the stock bought
  const lost = sum(data.outs.filter((o) => o.reason !== "return"));
  const returned = sum(data.outs.filter((o) => o.reason === "return"));
  const profit = sales - bought + returned - spent - lost;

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
      // listingId: the same product sold at the counter and online is one row, with its buy rate
      linesOf(typeof o.items === "string" ? JSON.parse(o.items) : o.items).forEach((i) => addItem({ ...i, price: parsePrice(i.price) }));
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

  // supplier dues: what the shop owes now, bills on credit and payments this month
  const dues = data.dues || [];
  const owedNow = Object.values(duesBySupplier(dues)).reduce((a, v) => a + Math.max(0, v), 0);
  const inMonth = dues.filter((d) => d.day >= fromDay && d.day < toDay);
  const supBills = sum(inMonth.filter((d) => d.type === "bill"), "amount");
  const supPaid = sum(inMonth.filter((d) => d.type === "payment"), "amount");
  const supReturned = sum(inMonth.filter((d) => d.type === "return"), "amount");

  // GST on counter bills, from each bill's own GST details (lib/gstReport.js) - for filing, check with your CA
  const gst = gstMonth(data.bills, shop);

  // the month's report as a WhatsApp message to the shop owner (Tamil + English labels)
  const report = [
    `📊 ${shop.shopName} - ${label}`,
    `🧾 ${t("Sales")}: ${rs(sales)}`,
    `📦 ${t("Stock bought (buy rate)")}: ${rs(bought)}`,
    ...(returned > 0 ? [`↩️ ${t("Returned to suppliers")}: ${rs(returned)}`] : []),
    ...byKind.filter(([, v]) => v > 0).map(([k, v]) => `${t(expenseLabel(k))}: ${rs(v)}`),
    ...(lost > 0 ? [`💥 ${t("Damaged / expired stock")}: ${rs(lost)}`] : []),
    `${profit >= 0 ? `✅ ${t("Profit")}` : `⚠️ ${t("Loss")}`}: ${rs(Math.abs(profit))}`,
    ...(canCredit ? [`📒 ${t("Credit given this month")}: ${rs(given)} · ${t("Paid back this month")}: ${rs(paid)} · ${t("Balance to collect (all customers)")}: ${rs(balance)}`] : []),
    ...(canDues && dues.length ? [`🏭 ${t("You owe suppliers")}: ${rs(owedNow)}`] : []),
    ...(gst.gst > 0 ? [`GST: ${rs(gst.gst)}`] : []),
    "",
    "Kadai Veedhi · kadaiveedhistore.com",
  ].join("\n");

  // the month's books as one Excel (CSV) file for the CA: summary, then every entry with its section
  const downloadBooks = async () => {
    const day = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("-");
    const r2 = (v) => (Math.round((Number(v) || 0) * 100) / 100).toFixed(2);
    const rows = [
      ["Summary", label, "Sales (counter + online)", "", "", r2(sales), "", ""],
      ["Summary", label, "Stock bought (buy rate)", "", "", r2(-bought), "", ""],
      ["Summary", label, "Returned to suppliers", "", "", r2(returned), "", ""],
      ...byKind.map(([k, v]) => ["Summary", label, expenseLabel(k).replace(/^\S+\s/, ""), "", "", r2(-v), "", ""]),
      ["Summary", label, "Damaged / expired stock", "", "", r2(-lost), "", ""],
      ["Summary", label, profit >= 0 ? "Profit" : "Loss", "", "", r2(profit), "", ""],
      ...gst.groups.flatMap((g) => [
        ...g.rows.map((x) => ["GST summary", label, `GST ${x.rate}%`, `CGST ${r2(x.cgst)} + SGST ${r2(x.sgst)}`, "", "", r2(x.taxable), r2(x.cgst + x.sgst), g.gstin]),
        ...(g.zero > 0 ? [["GST summary", label, "GST 0%", "", "", "", r2(g.zero), "0.00", g.gstin]] : []),
        ...(g.noRate > 0 ? [["GST summary", label, "No GST rate", "Please check", "", "", r2(g.noRate), "", g.gstin]] : []),
      ]),
    ];
    [...data.bills].reverse().forEach((b) => {
      const g = gstOfBill(b, shop);
      rows.push(["Counter bill", day(b.createdAt), b.id, [b.customerName, b.customerPhone, b.customerGstin].filter(Boolean).join(" "), b.payment, r2(b.total), g.length ? r2(g.reduce((a, x) => a + x.taxable, 0)) : "", g.length ? r2(g.reduce((a, x) => a + x.cgst + x.sgst, 0)) : "", gstinOn(b, shop)]);
    });
    online.forEach((o) => rows.push(["Online order", day(o.createdAt), o.id, o.name || "", o.paymentMethod || "", r2(o.total), "", ""]));
    [...data.ins].reverse().forEach((x) => rows.push(["Stock bought", day(x.createdAt), x.name, `${x.qty} × ${r2(x.buyRate)}`, x.unit || "", r2(-x.total), "", ""]));
    [...data.outs].reverse().forEach((x) => rows.push(["Stock out", day(x.at), x.name, `${x.qty} × ${r2(x.rate)} ${x.note || ""}`.trim(), stockOutLabel(x.reason).replace(/^\S+\s/, "") + (x.supplierName ? ` (${x.supplierName})` : ""), r2(x.reason === "return" ? x.total : -x.total), "", ""]));
    [...live].reverse().forEach((e) => rows.push(["Expense", day(e.day), expenseLabel(e.kind).replace(/^\S+\s/, ""), e.note || "", "", r2(-e.amount), "", ""]));
    [...(data.credit || [])].reverse().forEach((e) => rows.push(["Credit book", day(e.at), e.phone, e.type === "credit" ? "Credit given" : e.type === "void" ? "Credit bill cancelled" : "Paid back", e.mode || "", r2(e.type === "credit" ? e.amount : -e.amount), "", ""]));
    [...inMonth].reverse().forEach((d) => rows.push(["Supplier due", day(d.day), d.supplierName, d.type === "bill" ? `Bill on credit ${d.billNo || ""}`.trim() : d.type === "return" ? "Returned goods" : "Paid", d.mode || "", r2(d.type === "bill" ? d.amount : -d.amount), "", ""]));
    try {
      await exportCsv(`${shop.shopName} ${label} books`, ["Section", "Date", "Bill / name", "Detail", "Mode", "Amount (Rs)", "Taxable (Rs)", "GST (Rs)", "Shop GSTIN"], rows);
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    }
  };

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
        {returned > 0 ? <Line id="p-returned" l={`↩️ ${t("Returned to suppliers")}`} v={returned} color={COLORS.green} /> : null}
        {byKind.map(([k, v]) => (
          <Line key={k} id={`p-${k}`} l={t(expenseLabel(k))} v={v} minus />
        ))}
        <Line id="p-lost" l={`💥 ${t("Damaged / expired stock")}`} v={lost} minus />
        <Line id="p-profit" l={profit >= 0 ? `✅ ${t("Profit")}` : `⚠️ ${t("Loss")}`} v={Math.abs(profit)} bold color={profit >= 0 ? COLORS.green : COLORS.danger} />
        <Text style={styles.muted}>{t("Sales include credit bills. Stock bought = Add stock entries with a buy rate this month.")}</Text>
      </View>

      <View style={styles.row}>
        <Pressable nativeID="profit-wa" onPress={() => Linking.openURL(whatsappLink(report, shop.mobile))} style={[styles.btn, styles.btnSolid]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>💬 {t("Send this report to WhatsApp")}</Text>
        </Pressable>
        <Pressable nativeID="profit-xls" onPress={downloadBooks} style={styles.btn}>
          <Text style={styles.btnText}>⬇️ {t("Download for CA (Excel)")}</Text>
        </Pressable>
      </View>

      {canDues && dues.length ? (
        <View style={styles.card} nativeID="profit-dues">
          <Text style={styles.h3}>🏭 {t("Supplier dues")}</Text>
          <Line id="s-bills" l={t("Bought on credit this month")} v={supBills} />
          <Line id="s-paid" l={t("Paid to suppliers this month")} v={supPaid} color={COLORS.green} />
          {supReturned > 0 ? <Line id="s-returned" l={t("Goods returned this month")} v={supReturned} color={COLORS.green} /> : null}
          <Line id="s-owed" l={t("You owe suppliers")} v={owedNow} bold color={COLORS.danger} />
        </View>
      ) : null}

      {gst.groups.map((g) => (
        <View key={g.gstin} style={styles.card} nativeID={`profit-gst-${g.gstin}`}>
          <Text style={styles.h3}>🧾 {t("GST on counter bills")}</Text>
          <Text style={styles.muted}>GSTIN {g.gstin} · {t("{n} bills", { n: g.bills })}</Text>
          {g.rows.map((x) => (
            <View key={x.rate} style={styles.line}>
              <Text style={styles.lineText}>GST {x.rate}% · {t("Taxable")} {rs(x.taxable)}</Text>
              <Text style={styles.lineText}>CGST {rs(x.cgst)} · SGST {rs(x.sgst)}</Text>
            </View>
          ))}
          <Line id="g-total" l={t("Total GST")} v={g.gst} bold />
          {g.zero > 0 ? <Line id="g-zero" l={t("Sales of 0% items")} v={g.zero} /> : null}
          {g.noRate > 0 ? <Line id="g-norate" l={`⚠️ ${t("Sales of items with no GST rate")}`} v={g.noRate} color={COLORS.danger} /> : null}
          <Text style={styles.muted}>{t("Online orders are not included. Please check with your CA before filing.")}</Text>
        </View>
      ))}
      {gst.groups.length && gst.off.bills ? (
        <Text style={styles.muted} nativeID="g-off">{t("{n} bills ({a}) were made while GST was off. They are not in the GST numbers.", { n: gst.off.bills, a: rs(gst.off.total) })}</Text>
      ) : null}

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
