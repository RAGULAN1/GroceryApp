import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { brandOf } from "../../lib/brands";
import { typeOf } from "../../lib/types";
import { parsePrice } from "../../lib/price";
import ExportButtons from "./ExportButtons";

// Admin -> Reports -> Sales report -> 📊 Sales by: Categories / Types / Brands / Stores.
// Uses the orders of the chosen period (cancelled orders left out). Tap a row to see its orders.
const VIEWS = [
  ["category", "📦 Categories"],
  ["type", "🏷️ Types"],
  ["brand", "⭐ Brands"],
  ["store", "🏪 Stores"],
];
const itemsOf = (o) => {
  try {
    return JSON.parse(o.fields?.items?.stringValue || "[]");
  } catch {
    return [];
  }
};

/** Rows [{ name, qty, sales, orders:Set }] biggest first. view: category | type | brand | store | product */
export function salesRows(orders, byId, view) {
    const map = new Map();
    const add = (key, qty, amount, order) => {
      const r = map.get(key) || { name: key, qty: 0, sales: 0, orders: new Set() };
      r.qty += qty;
      r.sales += amount;
      r.orders.add(order);
      map.set(key, r);
    };
    for (const o of orders) {
      if (o.fields?.status?.stringValue === "Cancelled") continue;
      if (view === "store") {
        const store = o.fields?.shopName?.stringValue || (o.fields?.shopId?.stringValue ? "Partner shop" : "Kadai Veedhi");
        const fee = parseInt(o.fields?.deliveryFee?.integerValue || o.fields?.deliveryFee?.stringValue || 0, 10) || 0;
        const total = parseInt(o.fields?.total?.integerValue || 0, 10) || 0;
        add(store, itemsOf(o).reduce((n, it) => n + (Number(it.qty) || 1), 0), Math.max(0, total - fee), o);
        continue;
      }
      for (const it of itemsOf(o)) {
        const id = String(it.productId || it.id || "").split("__")[0];
        const p = byId.get(id) || { id, name: it.name, category: it.category };
        const qty = Number(it.qty) || 1;
        const amount = (parsePrice(it.price) || 0) * qty;
        const key =
          view === "product"
            ? p.name || String(it.name || "Item").replace(/\s*\([^)]*\)$/, "")
            : view === "category"
              ? it.category || p.category || "Other"
              : view === "brand"
                ? brandOf(p) || "No brand (loose)"
                : typeOf({ ...p, category: p.category || it.category }) || "Other";
        add(key, qty, amount, o);
      }
    }
    return [...map.values()].sort((a, b) => b.sales - a.sales);
}

export default function SalesBreakdown({ orders = [], products = [], onOpen, period = "" }) {
  const [view, setView] = useState("category");
  const [all, setAll] = useState(false);

  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const rows = useMemo(() => salesRows(orders, byId, view), [orders, byId, view]);

  const total = rows.reduce((s, r) => s + r.sales, 0);
  const top = rows[0]?.sales || 1;
  const shown = all ? rows : rows.slice(0, 15);

  return (
    <View style={styles.wrap} nativeID="sales-by">
      <Text style={styles.title}>📊 Sales by</Text>
      <View style={styles.tabs}>
        {VIEWS.map(([k, label]) => (
          <Pressable key={k} nativeID={`sales-by-${k}`} onPress={() => { setView(k); setAll(false); }} style={[styles.tab, view === k && styles.tabOn]}>
            <Text style={[styles.tabText, view === k && { color: "#fff" }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ExportButtons
        id="by"
        title={`Sales by ${VIEWS.find((v) => v[0] === view)[1].slice(3)}`}
        note={period}
        head={[VIEWS.find((v) => v[0] === view)[1].slice(3), "Qty", "Orders", "Sales (Rs)", "Share %"]}
        rows={() => rows.map((r) => [r.name, r.qty, r.orders.size, Math.round(r.sales), total ? Math.round((r.sales / total) * 100) : 0])}
      />
      {!rows.length ? (
        <Text style={styles.muted}>No sales in this period.</Text>
      ) : (
        <View style={styles.card}>
          <View style={styles.headRow}>
            <Text style={[styles.head, { flex: 2.4, textAlign: "left" }]}>{VIEWS.find((v) => v[0] === view)[1].slice(3)}</Text>
            <Text style={styles.head}>Qty</Text>
            <Text style={styles.head}>Orders</Text>
            <Text style={styles.head}>Sales</Text>
            <Text style={styles.head}>Share</Text>
          </View>
          {shown.map((r) => (
            <Pressable key={r.name} nativeID={`sales-row-${r.name}`} onPress={() => onOpen?.(`${r.name} Orders`, [...r.orders])} style={({ hovered }) => [styles.row, hovered && { backgroundColor: "#F7F9F5" }]}>
              <View style={{ flex: 2.4 }}>
                <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
                <View style={styles.barBg}>
                  <View style={[styles.bar, { width: `${(r.sales / top) * 100}%` }]} />
                </View>
              </View>
              <Text style={styles.cell}>{r.qty}</Text>
              <Text style={styles.cell}>{r.orders.size}</Text>
              <Text style={[styles.cell, { fontWeight: "800" }]}>₹{Math.round(r.sales)}</Text>
              <Text style={styles.cell}>{total ? Math.round((r.sales / total) * 100) : 0}%</Text>
            </Pressable>
          ))}
          {rows.length > 15 ? (
            <Pressable nativeID="sales-by-more" onPress={() => setAll(!all)} style={{ paddingTop: 10 }}>
              <Text style={styles.more}>{all ? "Show top 15" : `Show all ${rows.length}`}</Text>
            </Pressable>
          ) : null}
          <Text style={styles.note}>
            {view === "store" ? "Store sales = order total without the delivery charge." : "Item price × quantity."} Cancelled orders are left out. Tap a row to see its orders.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 16 },
  title: { fontSize: 18, fontWeight: "800", color: "#1A2E1A", marginBottom: 8 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#fff" },
  tabOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  tabText: { fontWeight: "700", color: "#1A2E1A" },
  muted: { color: "#888", paddingVertical: 8 },
  card: { backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#eee", padding: 10 },
  headRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#ddd", paddingBottom: 6, gap: 6 },
  head: { flex: 1, fontWeight: "800", fontSize: 12, color: "#444", textAlign: "right" },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "#f3f3f3", gap: 6 },
  name: { fontSize: 14, fontWeight: "700", color: "#1A2E1A" },
  barBg: { height: 5, backgroundColor: "#F0ECE2", borderRadius: 3, marginTop: 4 },
  bar: { height: 5, backgroundColor: "#C4622D", borderRadius: 3 },
  cell: { flex: 1, fontSize: 13, textAlign: "right", color: "#333" },
  more: { color: "#C4622D", fontWeight: "800" },
  note: { color: "#888", fontSize: 11, marginTop: 8 },
  bestBox: { flexGrow: 1, flexBasis: 140, backgroundColor: "#F7F9F5", borderRadius: 10, padding: 10 },
  bestLabel: { fontSize: 12, color: "#6B7468", fontWeight: "700" },
  bestName: { fontSize: 15, fontWeight: "800", color: "#1A2E1A", marginTop: 2 },
  bestAmt: { fontSize: 13, color: "#C4622D", fontWeight: "800" },
});

/** Admin -> Dashboard: 🏆 Most sold this month - top 5 products, and the top category, type, brand and store. */
export function MonthTopSellers({ orders = [], products = [], onMore }) {
  const byId = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);
  const now = new Date();
  const month = useMemo(
    () =>
      orders.filter((o) => {
        const d = new Date(o.fields?.createdAt?.stringValue || o.createTime || 0);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, now.getMonth()],
  );
  const top = useMemo(() => {
    const out = {};
    for (const v of ["product", "category", "type", "brand", "store"]) out[v] = salesRows(month, byId, v);
    return out;
  }, [month, byId]);
  const monthName = now.toLocaleDateString("en-IN", { month: "long" });
  const best = (v) => (v === "brand" ? top[v].find((r) => r.name !== "No brand (loose)") : top[v][0]);
  return (
    <View style={[styles.card, { marginBottom: 16, padding: 14 }]} nativeID="month-top">
      <Text style={styles.title}>🏆 Most sold in {monthName}</Text>
      {!top.product.length ? (
        <Text style={styles.muted}>No sales yet this month.</Text>
      ) : (
        <>
          {top.product.slice(0, 5).map((r, i) => (
            <View key={r.name} style={styles.row} nativeID={`month-top-${i}`}>
              <Text style={[styles.cell, { flex: 0.4, textAlign: "left", fontWeight: "800", color: "#C4622D" }]}>#{i + 1}</Text>
              <Text style={[styles.name, { flex: 3 }]} numberOfLines={1}>{r.name}</Text>
              <Text style={styles.cell}>{r.qty} sold</Text>
              <Text style={[styles.cell, { fontWeight: "800" }]}>₹{Math.round(r.sales)}</Text>
            </View>
          ))}
          <View style={[styles.tabs, { marginTop: 12, marginBottom: 0 }]}>
            {[
              ["category", "📦 Category"],
              ["type", "🏷️ Type"],
              ["brand", "⭐ Brand"],
              ["store", "🏪 Store"],
            ].map(([k, label]) =>
              best(k) ? (
                <View key={k} style={styles.bestBox} nativeID={`month-best-${k}`}>
                  <Text style={styles.bestLabel}>Top {label}</Text>
                  <Text style={styles.bestName} numberOfLines={1}>{best(k).name}</Text>
                  <Text style={styles.bestAmt}>₹{Math.round(best(k).sales)}</Text>
                </View>
              ) : null,
            )}
          </View>
        </>
      )}
      {onMore ? (
        <Pressable nativeID="month-top-more" onPress={onMore} style={{ paddingTop: 10 }}>
          <Text style={styles.more}>See the full sales report →</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
