import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { whatsappLink } from "../../lib/orderText";
import { COLORS } from "../../constants/store";
import { billLabel, fetchBills, paymentLabel, periodRange } from "../../lib/bills";
import { billText, getPaper, printBill } from "../../lib/billPrint";
import ExportButtons from "../admin/ExportButtons";
import { counterBill } from "./BillingTab";
import { formatPrice } from "../../lib/price";
import { useLang } from "../../lib/i18n";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const PERIODS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "Last 7 days"],
  ["month", "This month"],
  ["lastmonth", "Last month"],
  ["year", "This year"],
];
const dayKey = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayText = (k) => new Date(`${k}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const timeText = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/**
 * Shop -> Reports -> 📊 Sales & bills: counter bills + online orders for a period -
 * totals, day by day, every bill (print / WhatsApp), online orders, best sellers. Each part exports to Excel / PDF.
 */
export default function SalesTab({ shop, orders }) {
  const { t } = useLang();
  const [period, setPeriod] = useState("today");
  const [showBills, setShowBills] = useState(20);
  const periodText = t(PERIODS.find(([k]) => k === period)?.[1] || "");
  const [bills, setBills] = useState(null);
  const [from, to] = periodRange(period);

  useEffect(() => {
    setBills(null);
    fetchBills(shop.id, from, to)
      .then(setBills)
      .catch(() => setBills([]));
  }, [shop.id, from, to]);

  const inRange = (iso) => iso && iso >= from && (!to || iso < to);
  const paid = (bills || []).filter((b) => b.status !== "void");
  const counter = paid.reduce((s, b) => s + b.total, 0);
  const byMode = {};
  paid.forEach((b) => (byMode[b.payment] = (byMode[b.payment] || 0) + b.total));
  const online = (orders || []).filter((o) => inRange(o.createdAt));
  const delivered = online.filter((o) => o.status === "Delivered");
  const onlineTotal = delivered.reduce((s, o) => s + o.total, 0);
  const pending = online.filter((o) => !["Delivered", "Cancelled"].includes(o.status));

  // best sellers (counter + delivered online)
  const qty = {};
  paid.forEach((b) => b.items.forEach((i) => (qty[i.name] = (qty[i.name] || 0) + (Number(i.qty) || 0))));
  delivered.forEach((o) => o.items.forEach((i) => (qty[i.name] = (qty[i.name] || 0) + (Number(i.qty) || 0))));
  const best = Object.entries(qty)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  // day by day: counter bills + delivered online orders
  const days = {};
  const dayRow = (k) => (days[k] ||= { bills: 0, counter: 0, orders: 0, online: 0 });
  paid.forEach((b) => {
    const r = dayRow(dayKey(b.createdAt));
    r.bills += 1;
    r.counter += b.total;
  });
  delivered.forEach((o) => {
    const r = dayRow(dayKey(o.createdAt));
    r.orders += 1;
    r.online += o.total;
  });
  const dayRows = Object.entries(days).sort((a, b) => b[0].localeCompare(a[0]));
  const allBills = bills || [];

  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.h2}>📊 {t("Sales & bills report")}</Text>
      <View style={styles.row}>
        {PERIODS.map(([k, l]) => (
          <Pressable key={k} nativeID={`period-${k}`} onPress={() => setPeriod(k)} style={[styles.chip, period === k && styles.chipOn]}>
            <Text style={[styles.chipText, period === k && { color: "#fff" }]}>{t(l)}</Text>
          </Pressable>
        ))}
      </View>
      {bills === null ? <ActivityIndicator color={COLORS.green} /> : null}
      <View style={styles.grid} nativeID="sales-grid">
        <Cell big label={t("Total sales")} value={rs(counter + onlineTotal)} />
        <Cell label={`${t("Shop counter")} · ${t("{n} bills", { n: paid.length })}`} value={rs(counter)} />
        <Cell label={`${t("Online")} · ${t("{n} delivered", { n: delivered.length })}`} value={rs(onlineTotal)} />
        <Cell label={`${t("Online pending")} · ${pending.length}`} value={rs(pending.reduce((s, o) => s + o.total, 0))} />
      </View>
      <View style={styles.card}>
        <Text style={styles.h3}>{t("Counter sales by payment")}</Text>
        {Object.keys(byMode).length === 0 ? <Text style={styles.mu}>{t("No counter bills.")}</Text> : null}
        {Object.entries(byMode).map(([m, v]) => (
          <View key={m} style={styles.between}>
            <Text>{t(paymentLabel(m))}</Text>
            <Text style={{ fontWeight: "800" }}>{rs(v)}</Text>
          </View>
        ))}
        {(bills || []).some((b) => b.status === "void") ? <Text style={styles.mu}>{t("Cancelled bills are not counted ({n}).", { n: (bills || []).filter((b) => b.status === "void").length })}</Text> : null}
      </View>
      <View style={styles.card} nativeID="sales-days">
        <Text style={styles.h3}>📅 {t("Day by day")}</Text>
        <ExportButtons
          id="shop-days"
          title={`${shop.shopName} - ${t("Day by day")}`}
          note={periodText}
          head={["Day", "Bills", "Counter (Rs)", "Online orders", "Online (Rs)", "Total (Rs)"]}
          rows={() => dayRows.map(([k, d]) => [k, d.bills, d.counter, d.orders, d.online, d.counter + d.online])}
        />
        <View style={[styles.tr, styles.th]}>
          {[t("Day"), t("Bills"), t("Shop counter"), t("Online"), t("Total")].map((h, i) => (
            <Text key={h} style={[styles.td, i === 0 && styles.tdFirst, { fontWeight: "800" }]}>{h}</Text>
          ))}
        </View>
        {dayRows.length === 0 ? <Text style={styles.mu}>{t("No sales yet.")}</Text> : null}
        {dayRows.map(([k, d]) => (
          <View key={k} style={styles.tr}>
            <Text style={[styles.td, styles.tdFirst]}>{dayText(k)}</Text>
            <Text style={styles.td}>{d.bills}</Text>
            <Text style={styles.td}>{rs(d.counter)}</Text>
            <Text style={styles.td}>{rs(d.online)}</Text>
            <Text style={[styles.td, { fontWeight: "800" }]}>{rs(d.counter + d.online)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card} nativeID="sales-bills">
        <Text style={styles.h3}>🧾 {t("Bills")} ({allBills.length})</Text>
        <ExportButtons
          id="shop-bills"
          title={`${shop.shopName} - ${t("Bills")}`}
          note={periodText}
          head={["Bill", "Date", "Customer", "Phone", "Items", "Discount (Rs)", "Total (Rs)", "Payment", "Status"]}
          rows={() =>
            allBills.map((b) => [billLabel(b.billNo, b.offlineNo), timeText(b.createdAt), b.customerName, b.customerPhone, b.items.length, b.discount, b.total, paymentLabel(b.payment), b.status === "void" ? "Cancelled" : "Paid"])
          }
        />
        {allBills.length === 0 ? <Text style={styles.mu}>{t("No counter bills.")}</Text> : null}
        {allBills.slice(0, showBills).map((b) => (
          <View key={b.id} nativeID={`sales-bill-${b.id}`} style={[styles.billRow, b.status === "void" && { opacity: 0.5 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.billNo, b.status === "void" && { textDecorationLine: "line-through" }]}>
                {billLabel(b.billNo, b.offlineNo)} · {rs(b.total)}
              </Text>
              <Text style={styles.mu}>
                {timeText(b.createdAt)} · {t("{n} items", { n: b.items.length })} · {t(paymentLabel(b.payment))}
                {b.customerName ? ` · ${b.customerName}` : ""}
                {b.status === "void" ? ` · ${t("Cancelled")}` : ""}
              </Text>
            </View>
            <Pressable nativeID={`sales-print-${b.id}`} onPress={() => printBill(counterBill(b, shop), getPaper())} style={styles.small}>
              <Text style={styles.smallText}>🖨️</Text>
            </Pressable>
            {b.customerPhone ? (
              <Pressable onPress={() => Linking.openURL(whatsappLink(billText(counterBill(b, shop)), b.customerPhone))} style={styles.small}>
                <Text style={styles.smallText}>💬</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {allBills.length > showBills ? (
          <Pressable nativeID="sales-bills-more" onPress={() => setShowBills((n) => n + 50)} style={styles.chip}>
            <Text style={styles.chipText}>{t("Show more")} ({allBills.length - showBills})</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.card} nativeID="sales-online">
        <Text style={styles.h3}>🛵 {t("Online orders")} ({online.length})</Text>
        <ExportButtons
          id="shop-online"
          title={`${shop.shopName} - ${t("Online orders")}`}
          note={periodText}
          head={["Order", "Date", "Customer", "Amount (Rs)", "Payment", "Status"]}
          rows={() => online.map((o) => [`#${o.id.slice(-6).toUpperCase()}`, timeText(o.createdAt), o.name, o.total, o.paymentMethod, o.status])}
        />
        {online.length === 0 ? <Text style={styles.mu}>{t("No online orders.")}</Text> : null}
        {online.slice(0, 50).map((o) => (
          <View key={o.id} style={styles.billRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.billNo}>
                #{o.id.slice(-6).toUpperCase()} · {rs(o.total)}
              </Text>
              <Text style={styles.mu}>
                {timeText(o.createdAt)} · {o.name} · {t(o.status)}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.h3}>{t("Best sellers")}</Text>
        {best.length === 0 ? <Text style={styles.mu}>{t("No sales yet.")}</Text> : null}
        {best.map(([name, q]) => (
          <View key={name} style={styles.between}>
            <Text style={{ flex: 1 }}>{name}</Text>
            <Text style={{ fontWeight: "800" }}>× {q}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Cell({ label, value, big }) {
  return (
    <View style={[styles.cell, big && { backgroundColor: COLORS.green }]}>
      <Text style={[styles.cellLabel, big && { color: "#CFE0C8" }]}>{label}</Text>
      <Text style={[styles.cellValue, big && { color: "#fff", fontSize: 24 }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexGrow: 1, minWidth: 150, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 12 },
  cellLabel: { color: COLORS.muted, fontSize: 13 },
  cellValue: { color: COLORS.text, fontSize: 20, fontWeight: "800", marginTop: 2 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 6 },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  mu: { color: COLORS.muted },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  h2: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  tr: { flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#f1f1f1" },
  th: { borderBottomColor: "#ddd" },
  td: { flex: 1, fontSize: 13, textAlign: "right", color: COLORS.text },
  tdFirst: { flex: 1.4, textAlign: "left" },
  billRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f1f1f1" },
  billNo: { fontWeight: "800", color: COLORS.text },
  small: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  smallText: { fontSize: 15 },
});
