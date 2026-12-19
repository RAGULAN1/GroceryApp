import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { FIREBASE_API_KEY, authFetch } from "../../lib/session";
import ExportButtons from "./ExportButtons";
import { FChip, FRow, FilterPanel } from "./AdminFilters";

const GREEN = "#1A2E1A";
const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? "";
const rs = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const PERIODS = [
  ["month", "This month", (d, now) => d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()],
  [
    "last",
    "Last month",
    (d, now) => {
      const m = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear();
    },
  ],
  ["week", "Last 7 days", (d, now) => d >= new Date(now - 7 * 86400000)],
  ["all", "All time", () => true],
];

/**
 * Admin -> 📊 Reports -> 📈 Sales by shop (and one shop on its details page): delivered orders per partner shop, their item sales,
 * Kadai Veedhi's commission (% set per shop) and what the shop gets. Money is settled outside the app.
 */
export default function ShopSales({ orders, shops, onShopChanged }) {
  const [period, setPeriod] = useState("month");
  const [rates, setRates] = useState({});
  const now = new Date();
  const test = PERIODS.find((p) => p[0] === period)[2];

  const rows = shops
    .filter((s) => s.status === "approved" || s.status === "blocked")
    .map((s) => {
      const mine = (orders || []).filter((o) => v(o.fields, "shopId") === s.id);
      const inPeriod = mine.filter((o) => {
        const d = new Date(v(o.fields, "createdAt") || o.createTime || 0);
        return test(d, now);
      });
      const delivered = inPeriod.filter((o) => v(o.fields, "status") === "Delivered");
      const sales = delivered.reduce((sum, o) => sum + (Number(v(o.fields, "total")) || 0) - (Number(v(o.fields, "deliveryFee")) || 0), 0);
      const fees = delivered.reduce((sum, o) => sum + (Number(v(o.fields, "deliveryFee")) || 0), 0);
      const pct = Number(s.commissionPercent) || 0;
      return {
        shop: s,
        orders: inPeriod.length,
        delivered: delivered.length,
        open: inPeriod.filter((o) => !["Delivered", "Cancelled"].includes(v(o.fields, "status"))).length,
        cancelled: inPeriod.filter((o) => v(o.fields, "status") === "Cancelled").length,
        pickups: delivered.filter((o) => v(o.fields, "deliveryBy") === "kadai").length,
        sales,
        fees,
        pct,
        commission: (sales * pct) / 100,
      };
    })
    .sort((a, b) => b.sales - a.sales);

  const saveRate = async (shop) => {
    const pct = Math.max(0, Math.min(50, Number(rates[shop.id]) || 0));
    try {
      const res = await authFetch(`https://firestore.googleapis.com/v1/projects/kadai-veedhi/databases/(default)/documents/shops/${shop.id}?updateMask.fieldPaths=commissionPercent&key=${FIREBASE_API_KEY}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { commissionPercent: { stringValue: String(pct) } } }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      onShopChanged?.({ ...shop, commissionPercent: String(pct) });
      setRates((r) => ({ ...r, [shop.id]: undefined }));
    } catch (e) {
      showAlert("Could not save", e.message);
    }
  };

  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.title}>📈 Sales by shop</Text>
      <Text style={styles.help}>
        Only delivered orders count. Sales = order total without the delivery charge. Set each shop&apos;s commission % and settle the money with the shop outside
        the app (cash / UPI).
      </Text>
      <FilterPanel>
        <FRow label="Period:">
          {PERIODS.map(([k, l]) => (
            <FChip key={k} label={l} active={period === k} onPress={() => setPeriod(k)} />
          ))}
        </FRow>
      </FilterPanel>
      <ExportButtons
        id="shops"
        title={rows.length === 1 ? `Sales - ${rows[0].shop.shopName}` : "Sales by shop"}
        note={PERIODS.find((p) => p[0] === period)[1]}
        head={["Shop", "Orders", "Delivered", "Open", "Cancelled", "Our pickups", "Sales (Rs)", "Delivery charges (Rs)", "Commission %", "Commission (Rs)", "Shop gets (Rs)"]}
        rows={() => rows.map((r) => [r.shop.shopName, r.orders, r.delivered, r.open, r.cancelled, r.pickups, Math.round(r.sales), Math.round(r.fees), r.pct, Math.round(r.commission), Math.round(r.sales - r.commission)])}
      />
      {rows.length === 0 ? <Text style={styles.muted}>No approved shops yet.</Text> : null}
      {rows.map((r) => (
        <View key={r.shop.id} style={styles.card} nativeID={`sales-${r.shop.id}`}>
          <Text style={styles.name}>{r.shop.shopName}</Text>
          <Text style={styles.line}>
            Orders {r.orders} · ✅ Delivered {r.delivered} · ⏳ Open {r.open} · ❌ Cancelled {r.cancelled} · 🚚 Our pickups {r.pickups}
          </Text>
          <View style={styles.grid}>
            <Cell label="Sales" value={rs(r.sales)} />
            <Cell label="Delivery charges" value={rs(r.fees)} />
            <Cell label={`Commission (${r.pct}%)`} value={rs(r.commission)} strong />
            <Cell label="Shop gets" value={rs(r.sales - r.commission)} />
          </View>
          <View style={styles.rateRow}>
            <Text style={styles.small}>Commission %</Text>
            <TextInput
              value={rates[r.shop.id] ?? String(r.pct)}
              onChangeText={(t) => setRates((x) => ({ ...x, [r.shop.id]: t.replace(/[^\d.]/g, "") }))}
              keyboardType="numeric"
              style={styles.input}
            />
            {rates[r.shop.id] !== undefined && rates[r.shop.id] !== String(r.pct) ? (
              <Pressable onPress={() => saveRate(r.shop)} style={styles.btn}>
                <Text style={styles.btnText}>💾 Save</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}
      {rows.length > 1 ? (
        <View style={[styles.card, { backgroundColor: "#F3F7F0" }]}>
          <Text style={styles.name}>All partner shops</Text>
          <View style={styles.grid}>
            <Cell label="Sales" value={rs(sum("sales"))} />
            <Cell label="Commission" value={rs(sum("commission"))} strong />
            <Cell label="Delivered orders" value={String(sum("delivered"))} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Cell({ label, value, strong }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.small}>{label}</Text>
      <Text style={[styles.value, strong && { color: "#C4622D" }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: "800", color: GREEN, marginTop: 10 },
  help: { color: "#555", lineHeight: 19 },
  muted: { color: "#777" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 6 },
  name: { fontSize: 16, fontWeight: "800", color: GREEN },
  line: { color: "#444" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { minWidth: 130, backgroundColor: "#FAFAF7", borderRadius: 8, padding: 8 },
  small: { color: "#777", fontSize: 12 },
  value: { fontSize: 17, fontWeight: "800", color: GREEN },
  rateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, width: 70, color: "#222" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  btnText: { color: GREEN, fontWeight: "700" },
});
