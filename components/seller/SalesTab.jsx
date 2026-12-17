import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { fetchBills, paymentLabel, periodRange } from "../../lib/bills";
import { formatPrice } from "../../lib/price";
import { useLang } from "../../lib/i18n";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const PERIODS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "Last 7 days"],
  ["month", "This month"],
];

/** Seller dashboard -> 📊 Sales: counter bills + online orders for a period. */
export default function SalesTab({ shop, orders }) {
  const { t } = useLang();
  const [period, setPeriod] = useState("today");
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

  return (
    <View style={{ gap: 12 }}>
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
});
