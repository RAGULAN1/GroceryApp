import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { fetchBills, periodRange } from "../../lib/bills";
import { expiringSoon } from "../../lib/expiry";
import { formatPrice } from "../../lib/price";
import { shopDelivers } from "../../lib/roles";
import { fetchAllShops, fetchListings, planDue, planLine, stockOf } from "../../lib/shops";

const GREEN = "#1A2E1A";
const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const LOW_AT = 5; // same as the shop's own Dashboard

/**
 * Admin -> Dashboard -> 🏪 Shops today (Super Admin only): every approved shop's own Dashboard in one table -
 * today's and this month's sales (counter bills + delivered online orders), online orders waiting,
 * low stock and expiring items, and a button to open that shop's screen (/admin-shop).
 * orders: Admin's order list (Firestore documents, all shops).
 */
export default function ShopsDashboard({ orders = [] }) {
  const router = useRouter();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [d0] = periodRange("today");
  const [m0] = periodRange("month");

  const load = useCallback(async () => {
    try {
      setError("");
      const shops = (await fetchAllShops()).filter((s) => s.status === "approved");
      const out = await Promise.all(
        shops.map(async (s) => {
          const [bills, items] = await Promise.all([fetchBills(s.id, m0).catch(() => null), fetchListings(s.id).catch(() => null)]);
          const paid = (bills || []).filter((b) => b.status !== "void");
          const live = (items || []).filter((x) => x.active !== false);
          return {
            shop: s,
            billsToday: paid.filter((b) => b.createdAt >= d0).reduce((t, b) => t + b.total, 0),
            billsMonth: paid.reduce((t, b) => t + b.total, 0),
            billsCount: paid.filter((b) => b.createdAt >= d0).length,
            billsOk: bills !== null,
            low: live.filter((x) => stockOf(x) !== null && stockOf(x) <= LOW_AT).length,
            expiring: expiringSoon(live).length,
            items: live.length,
          };
        }),
      );
      setRows(out);
    } catch (e) {
      setError(e.message);
      setRows([]);
    }
  }, [d0, m0]);
  useEffect(() => {
    load();
  }, [load]);

  // online orders per shop, from Admin's order list
  const f = (o, k) => o.fields?.[k]?.stringValue || "";
  const num = (o) => parseInt(o.fields?.total?.integerValue, 10) || Number(o.fields?.total?.doubleValue) || 0;
  const onlineOf = (shopId) => {
    const mine = orders.filter((o) => f(o, "shopId") === shopId);
    const done = (from) => mine.filter((o) => f(o, "status") === "Delivered" && (f(o, "createdAt") || o.createTime || "") >= from);
    return {
      today: done(d0).reduce((t, o) => t + num(o), 0),
      month: done(m0).reduce((t, o) => t + num(o), 0),
      waiting: mine.filter((o) => f(o, "status") === "Placed").length,
    };
  };

  const list = (rows || []).map((r) => ({ ...r, online: onlineOf(r.shop.id) }));
  const all = list.reduce(
    (t, r) => ({ today: t.today + r.billsToday + r.online.today, month: t.month + r.billsMonth + r.online.month, waiting: t.waiting + r.online.waiting, low: t.low + r.low }),
    { today: 0, month: 0, waiting: 0, low: 0 },
  );

  return (
    <View nativeID="shops-dashboard" style={styles.wrap}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={[styles.title, { flex: 1 }]}>🏪 Shops today</Text>
        <Pressable nativeID="shops-dash-refresh" onPress={load} style={styles.refresh}>
          <Text style={styles.refreshText}>↻ Refresh</Text>
        </Pressable>
      </View>
      <Text style={styles.muted}>{"Each shop's own Dashboard: counter bills + delivered online orders. Only you (Super Admin) see this."}</Text>
      {error ? <Text style={styles.warn}>⚠️ {error}</Text> : null}
      {rows === null ? <ActivityIndicator color={GREEN} style={{ marginVertical: 12 }} /> : null}
      {rows && !rows.length ? <Text style={styles.muted}>No approved shops yet.</Text> : null}
      {list.length ? (
        <View style={styles.totals} nativeID="shops-dash-total">
          <Text style={styles.total}>💰 Today {rs(all.today)}</Text>
          <Text style={styles.total}>📅 This month {rs(all.month)}</Text>
          <Text style={[styles.total, all.waiting && styles.hot]}>🆕 Waiting {all.waiting}</Text>
          <Text style={[styles.total, all.low && styles.hot]}>⚠️ Low stock {all.low}</Text>
        </View>
      ) : null}
      {list.map((r) => (
        <View key={r.shop.id} nativeID={`shops-dash-${r.shop.id}`} style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Text style={[styles.name, { flex: 1 }]}>
              {r.shop.shopName} <Text style={styles.muted}>· {[r.shop.area, r.shop.district].filter(Boolean).join(", ")}</Text>
            </Text>
            <Text style={styles.plan}>{r.shop.role || "No plan"}{shopDelivers(r.shop) ? "" : " · Tick & Pick only"}</Text>
            <Text style={[styles.plan, { backgroundColor: r.shop.open === false ? "#F8D7DA" : "#D4EDDA" }]}>{r.shop.open === false ? "Closed" : "Open"}</Text>
          </View>
          {planDue(r.shop) ? <Text nativeID={`shops-dash-pay-${r.shop.id}`} style={styles.payDue}>{planLine(r.shop)}</Text> : null}
          <View style={styles.stats}>
            <Stat label="Today" value={rs(r.billsToday + r.online.today)} sub={`${r.billsCount} bills · ${rs(r.online.today)} online`} />
            <Stat label="This month" value={rs(r.billsMonth + r.online.month)} sub={r.billsOk ? "" : "bills not loaded"} />
            <Stat label="Orders waiting" value={String(r.online.waiting)} hot={r.online.waiting > 0} />
            <Stat label="Low stock" value={String(r.low)} hot={r.low > 0} />
            <Stat label="Expiring soon" value={String(r.expiring)} hot={r.expiring > 0} />
            <Stat label="Products" value={String(r.items)} />
          </View>
          <Pressable nativeID={`shops-dash-open-${r.shop.id}`} onPress={() => router.push(`/admin-shop?id=${encodeURIComponent(r.shop.id)}`)} style={styles.open}>
            <Text style={styles.openText}>🏪 Open shop screen ›</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function Stat({ label, value, sub, hot }) {
  return (
    <View style={[styles.stat, hot && { backgroundColor: "#FFF3CD" }]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, hot && { color: "#C4622D" }]}>{value}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#eee", padding: 14, marginBottom: 12, gap: 8 },
  title: { fontSize: 17, fontWeight: "800", color: GREEN },
  muted: { fontSize: 12, color: "#888", fontWeight: "400" },
  warn: { fontSize: 13, color: "#856404", backgroundColor: "#FFF3CD", padding: 8, borderRadius: 8 },
  refresh: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  refreshText: { fontWeight: "700", color: GREEN, fontSize: 13 },
  totals: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  total: { backgroundColor: "#E8F3E8", color: GREEN, fontWeight: "800", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, overflow: "hidden" },
  hot: { backgroundColor: "#FFF3CD", color: "#C4622D" },
  card: { borderWidth: 1, borderColor: "#eee", borderRadius: 12, padding: 12, gap: 8, backgroundColor: "#FAFAF7" },
  name: { fontSize: 15, fontWeight: "800", color: GREEN },
  payDue: { fontSize: 13, fontWeight: "800", color: "#B3261E", backgroundColor: "#FDF0EF", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, alignSelf: "flex-start" },
  plan: { fontSize: 12, fontWeight: "700", color: "#155724", backgroundColor: "#E8F3E8", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, overflow: "hidden" },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: { flexGrow: 1, flexBasis: 120, backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#eee", padding: 8 },
  statLabel: { fontSize: 11, color: "#777", fontWeight: "700" },
  statValue: { fontSize: 18, fontWeight: "900", color: GREEN },
  statSub: { fontSize: 11, color: "#888" },
  open: { alignSelf: "flex-start", backgroundColor: GREEN, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  openText: { color: "#fff", fontWeight: "800" },
});
