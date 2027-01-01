import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { fetchBills, periodRange } from "../../lib/bills";
import { useLang } from "../../lib/i18n";
import { whatsappLink } from "../../lib/orderText";
import { formatPrice } from "../../lib/price";
import { balanceOf } from "../../lib/pickupBalance";
import { shopCan } from "../../lib/roles";
import { loadCreditMonth, loadExpenses, loadSupplierDues, ymd } from "../../lib/shopBooks";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const sum = (list, k = "total") => list.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const isCash = (method) => /cash/i.test(String(method || ""));

/**
 * Shop screen -> Reports -> 🌙 Day closing (the "Sales & bills" tick): the day's money by payment type -
 * counter bills (cash / UPI / card / credit), credit paid back, online orders, expenses and supplier
 * payments - and how much cash should be in the drawer. Count the cash to see if it is short.
 * Print it, or WhatsApp it to the shop owner. Nothing is saved; it is worked out from the day's records.
 */
export default function DayCloseTab({ shop, orders }) {
  const { t } = useLang();
  const canOrders = shopCan(shop, "orders");
  const [which, setWhich] = useState("today");
  const [data, setData] = useState(null);
  const [opening, setOpening] = useState("");
  const [counted, setCounted] = useState("");

  const [from, toRaw] = periodRange(which);
  const to = toRaw || new Date(new Date(from).getTime() + 86400000).toISOString();
  const day = ymd(new Date(from));
  const next = ymd(new Date(new Date(from).getTime() + 86400000));

  const load = useCallback(async () => {
    setData(null);
    const safe = (p) => p.catch(() => null);
    const [bills, credit, exps, dues] = await Promise.all([
      safe(fetchBills(shop.id, from, to)),
      shopCan(shop, "billing") ? safe(loadCreditMonth(shop.id, from, to)) : null,
      safe(loadExpenses(shop.id, day, next)),
      shopCan(shop, "products") || shopCan(shop, "sales") ? safe(loadSupplierDues(shop.id)) : null,
    ]);
    setData({ bills: bills || [], credit: credit || [], exps: (exps || []).filter((e) => e.active !== false), dues: (dues || []).filter((d) => d.day === day), failed: !bills });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shop ticks do not change while open
  }, [shop.id, from, to, day, next]);
  useEffect(() => {
    load();
  }, [load]);

  const header = (
    <View style={styles.card}>
      <Text style={styles.h2}>🌙 {t("Day closing")}</Text>
      <View style={styles.row}>
        {[["today", t("Today")], ["yesterday", t("Yesterday")]].map(([k, l]) => (
          <Pressable key={k} nativeID={`close-${k}`} onPress={() => setWhich(k)} style={[styles.chip, which === k && styles.chipOn]}>
            <Text style={[styles.chipText, which === k && { color: "#fff" }]}>{l}</Text>
          </Pressable>
        ))}
        <Text style={styles.muted}>{new Date(from).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</Text>
      </View>
    </View>
  );
  if (!data) return <View style={{ gap: 12 }}>{header}<ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} /></View>;

  const live = data.bills.filter((b) => b.status !== "void");
  const voided = data.bills.filter((b) => b.status === "void");
  const by = (k) => live.filter((b) => (b.payment || "cash") === k);
  const billCash = sum(by("cash"));
  const billUpi = sum(by("upi"));
  const billCard = sum(by("card"));
  const billCredit = sum(by("credit"));
  const paidBack = data.credit.filter((e) => e.type === "payment");
  const backCash = sum(paidBack.filter((e) => e.mode !== "upi"), "amount");
  const backUpi = sum(paidBack.filter((e) => e.mode === "upi"), "amount");
  // online orders delivered (made on this day); the shop's own boy collects cash on delivery
  const online = canOrders ? (orders || []).filter((o) => o.status === "Delivered" && o.createdAt >= from && o.createdAt < to) : [];
  // Tick & Pick "half now": the rest paid in cash, counted on the day it was received
  const balCash = canOrders ? (orders || []).filter((o) => o.balanceStatus === "cash" && o.balanceAt >= from && o.balanceAt < to) : [];
  const balSum = (list) => list.reduce((s, o) => s + balanceOf(o), 0);
  const balEarlier = balSum(balCash.filter((o) => !online.includes(o)));
  const onlineCash = sum(online.filter((o) => isCash(o.paymentMethod) && o.deliveryBy !== "kadai" && o.paymentStatus !== "paid")) + balSum(balCash.filter((o) => online.includes(o)));
  const onlineOther = sum(online) - onlineCash;
  const spent = sum(data.exps, "amount");
  const supCash = sum(data.dues.filter((d) => d.type === "payment" && d.mode === "cash"), "amount");
  const supOther = sum(data.dues.filter((d) => d.type === "payment" && d.mode !== "cash"), "amount");
  const cashIn = billCash + backCash + onlineCash + balEarlier;
  const cashOut = spent + supCash;
  const drawer = (Number(opening) || 0) + cashIn - cashOut;
  const diff = counted === "" ? null : Math.round((Number(counted) - drawer) * 100) / 100;

  const lines = [
    [t("Counter bills"), sum(live), `${live.length} ${t("bills")}${voided.length ? ` · ${voided.length} ${t("cancelled")}` : ""}`],
    [`  💵 ${t("Cash")}`, billCash],
    [`  📱 ${t("UPI")}`, billUpi],
    [`  💳 ${t("Card")}`, billCard],
    [`  📒 ${t("Credit (pay later)")}`, billCredit],
    [`📒 ${t("Credit paid back")} (💵 ${rs(backCash)} · 📱 ${rs(backUpi)})`, backCash + backUpi],
    ...(canOrders ? [[`🛵 ${t("Online orders delivered")} (💵 ${rs(onlineCash)} · ${t("other")} ${rs(onlineOther)})`, sum(online), `${online.length} ${t("orders")}`]] : []),
    ...(balEarlier ? [[`🛍️ ${t("Tick & Pick balance paid in cash")} (${t("other days' orders")})`, balEarlier]] : []),
    [`🧾 ${t("Expenses (cash)")}`, -spent],
    [`🏭 ${t("Paid to suppliers")} (💵 ${rs(supCash)} · ${t("other")} ${rs(supOther)})`, -(supCash + supOther)],
  ];

  const text = [
    `🌙 ${shop.shopName} - ${t("Day closing")} ${new Date(from).toLocaleDateString("en-IN")}`,
    ...lines.map(([l, v, sub]) => `${l.trim()}: ${v < 0 ? "-" : ""}${rs(Math.abs(v))}${sub ? ` (${sub})` : ""}`),
    `💰 ${t("Cash in drawer should be")}: ${rs(drawer)}${opening ? ` (${t("opening cash")} ${rs(opening)})` : ""}`,
    ...(diff === null ? [] : [`${t("Counted")}: ${rs(counted)} · ${diff === 0 ? `✓ ${t("Matches")}` : diff < 0 ? `${t("Short")} ${rs(-diff)}` : `${t("Extra")} ${rs(diff)}`}`]),
  ].join("\n");

  const print = () => {
    if (Platform.OS !== "web") return;
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    w.document.write(`<html><head><meta charset="utf-8"><title>Day closing</title></head><body style="font-family:sans-serif;max-width:360px"><pre style="white-space:pre-wrap;font-size:14px">${esc(text)}</pre><script>print()</script></body></html>`);
    w.document.close();
  };

  return (
    <View style={{ gap: 12 }}>
      {header}
      {data.failed ? <Text style={styles.warn}>⚠️ {t("Some numbers could not be loaded. Please check the internet and open this page again.")}</Text> : null}
      <View style={styles.card} nativeID="close-sum">
        {lines.map(([l, v, sub], i) => (
          <View key={i} style={styles.line}>
            <Text style={[styles.lineText, !l.startsWith("  ") && { fontWeight: "700" }]}>
              {l}
              {sub ? <Text style={styles.muted}> · {sub}</Text> : null}
            </Text>
            <Text style={[styles.lineText, { fontWeight: "800", color: v < 0 ? COLORS.danger : COLORS.text }]}>
              {v < 0 ? "− " : ""}
              {rs(Math.abs(v))}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.card} nativeID="close-drawer">
        <Text style={styles.h3}>💰 {t("Cash in the drawer")}</Text>
        <View style={styles.row}>
          <Text style={styles.label}>{t("Opening cash (morning)")}</Text>
          <TextInput nativeID="close-opening" value={opening} onChangeText={(v) => setOpening(v.replace(/[^\d.]/g, ""))} placeholder="₹0" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { width: 120 }]} />
        </View>
        <Text style={styles.big} nativeID="close-should">
          {t("Cash in drawer should be")}: {rs(drawer)}
        </Text>
        <Text style={styles.muted}>{t("Opening cash + cash bills + cash paid back + cash on delivery by your boy − expenses − cash paid to suppliers.")}</Text>
        <View style={styles.row}>
          <Text style={styles.label}>{t("Cash you counted")}</Text>
          <TextInput nativeID="close-counted" value={counted} onChangeText={(v) => setCounted(v.replace(/[^\d.]/g, ""))} placeholder="₹" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { width: 120 }]} />
          {diff !== null ? (
            <Text nativeID="close-diff" style={[styles.diff, { color: diff === 0 ? COLORS.green : COLORS.danger }]}>
              {diff === 0 ? `✓ ${t("Matches")}` : diff < 0 ? `⚠️ ${t("Short")} ${rs(-diff)}` : `${t("Extra")} ${rs(diff)}`}
            </Text>
          ) : null}
        </View>
        <View style={styles.row}>
          <Pressable nativeID="close-wa" onPress={() => Linking.openURL(whatsappLink(text, shop.mobile))} style={[styles.btn, styles.btnSolid]}>
            <Text style={[styles.btnText, { color: "#fff" }]}>💬 {t("WhatsApp to owner")}</Text>
          </Pressable>
          {Platform.OS === "web" ? (
            <Pressable nativeID="close-print" onPress={print} style={styles.btn}>
              <Text style={styles.btnText}>🖨️ {t("Print")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  h3: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  big: { fontSize: 19, fontWeight: "900", color: COLORS.green },
  muted: { fontSize: 12, color: COLORS.muted, fontWeight: "400" },
  warn: { fontSize: 13, color: COLORS.danger, fontWeight: "700" },
  label: { fontSize: 14, fontWeight: "700", color: COLORS.text, minWidth: 170 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 10, paddingVertical: 4 },
  lineText: { fontSize: 14, color: COLORS.text, flexShrink: 1 },
  diff: { fontSize: 15, fontWeight: "900" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, color: COLORS.text, backgroundColor: "#fff" },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnText: { fontWeight: "800", color: COLORS.green },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "700", color: COLORS.text },
});
