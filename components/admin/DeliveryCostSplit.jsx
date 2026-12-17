import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { whatsappLink } from "../../lib/orderText";

const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? "";
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthName = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });
};
const COST_KEY = (ym) => `kv_delivery_cost_${ym}`;

/** Delivered orders of one month that our delivery person took, counted per shop. */
export function deliveriesByShop(orders, ym) {
  const by = {};
  for (const o of orders) {
    const f = o.f || o.fields || {};
    if (v(f, "status") !== "Delivered" || v(f, "fulfilment") === "pickup") continue;
    const shopId = v(f, "shopId");
    if (shopId && (v(f, "deliveryBy") || "self") !== "kadai") continue; // the shop delivered it itself
    const when = v(f, "deliveredAt") || v(f, "createdAt") || o.createTime || "";
    if (!String(when).startsWith(ym)) continue;
    const key = shopId || "store";
    by[key] = by[key] || { key, shopId, name: shopId ? v(f, "shopName") || "Shop" : "Kadai Veedhi (our store)", count: 0, fees: 0 };
    by[key].count += 1;
    by[key].fees += Number(v(f, "deliveryFee")) || 0;
  }
  return Object.values(by).sort((a, b) => b.count - a.count);
}

/** Splits the month's delivery cost by how many deliveries each shop had (rounded; the last one takes the rest). */
export function splitCost(rows, cost) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  if (!total || !(cost > 0)) return rows.map((r) => ({ ...r, share: 0 }));
  let left = Math.round(cost);
  return rows.map((r, i) => {
    const share = i === rows.length - 1 ? left : Math.round((cost * r.count) / total);
    left -= share;
    return { ...r, share };
  });
}

/**
 * Admin -> 🚚 Deliveries -> 💸 Delivery cost split (PLAN.md Phase 3): one delivery person for nearby shops;
 * the month's cost (salary + petrol) is shared by the number of deliveries each shop had. Send each shop its share on WhatsApp.
 */
export default function DeliveryCostSplit({ orders, shops = {} }) {
  const now = new Date();
  const months = [monthKey(now), monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1))];
  const [ym, setYm] = useState(months[0]);
  const [cost, setCost] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      setCost(localStorage.getItem(COST_KEY(ym)) || "");
    } catch {
      setCost("");
    }
  }, [ym]);
  const saveCost = (c) => {
    setCost(c);
    try {
      localStorage.setItem(COST_KEY(ym), c);
    } catch {
      // ignore
    }
  };
  const rows = splitCost(deliveriesByShop(orders, ym), Number(cost) || 0);
  const total = rows.reduce((s, r) => s + r.count, 0);
  const perDelivery = total && Number(cost) > 0 ? Math.round((Number(cost) / total) * 10) / 10 : 0;
  const message = (r) =>
    [
      `🚚 Kadai Veedhi - டெலிவரி செலவு / Delivery cost - ${monthName(ym)}`,
      "",
      `${r.name}: ${r.count} டெலிவரிகள் / deliveries`,
      `ஒரு டெலிவரிக்கு / Per delivery: ₹${perDelivery}`,
      `உங்கள் பங்கு / Your share: ₹${r.share}`,
      "",
      "நன்றி / Thank you",
    ].join("\n");
  return (
    <View style={styles.card} nativeID="delivery-split">
      <Pressable onPress={() => setOpen(!open)} style={styles.head}>
        <Text style={styles.title}>💸 Delivery cost split (shared delivery person)</Text>
        <Text style={styles.link}>{open ? "▴ Hide" : "▾ Show"}</Text>
      </Pressable>
      {open ? (
        <>
          <View style={styles.row}>
            {months.map((m) => (
              <Pressable key={m} onPress={() => setYm(m)} style={[styles.chip, ym === m && styles.chipOn]}>
                <Text style={[styles.chipText, ym === m && { color: "#fff" }]}>{monthName(m)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <Text style={styles.small}>Delivery cost this month (salary + petrol) ₹</Text>
            <TextInput nativeID="split-cost" value={cost} onChangeText={(c) => saveCost(c.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="12000" placeholderTextColor="#aaa" style={styles.input} />
          </View>
          {rows.length === 0 ? <Text style={styles.small}>No deliveries by our delivery person in {monthName(ym)} yet.</Text> : null}
          {rows.map((r) => {
            const mobile = r.shopId ? String(shops[r.shopId]?.mobile || "").replace(/\D/g, "").slice(-10) : "";
            return (
              <View key={r.key} style={styles.line} nativeID={`split-${r.key}`}>
                <Text style={{ flex: 1, fontWeight: "700", color: "#222" }}>
                  {r.shopId ? "🏪" : "🏬"} {r.name}
                </Text>
                <Text style={styles.small}>
                  {r.count} deliveries · customers paid ₹{r.fees}
                </Text>
                <Text style={styles.share}>₹{r.share}</Text>
                {r.shopId && Number(cost) > 0 ? (
                  <Pressable nativeID={`split-wa-${r.key}`} onPress={() => Linking.openURL(whatsappLink(message(r), mobile))} style={styles.wa}>
                    <Text style={styles.waText}>💬 Send</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {total ? (
            <Text style={styles.small}>
              {total} deliveries in all{perDelivery ? ` · ₹${perDelivery} per delivery` : " · type the cost to split it"}. The cost is kept on this device.
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#F3F7FB", borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: "#d6e2ee", marginBottom: 12 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { fontWeight: "800", color: "#1A2E1A", fontSize: 15, flex: 1 },
  link: { color: "#1A2E1A", fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  chip: { borderWidth: 1, borderColor: "#1A2E1A", borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: "#1A2E1A" },
  chipText: { color: "#1A2E1A", fontWeight: "700" },
  input: { width: 100, borderWidth: 1, borderColor: "#ccc", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#fff", color: "#222" },
  small: { color: "#666", fontSize: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap", borderTopWidth: 1, borderTopColor: "#e2e8ef", paddingTop: 6 },
  share: { fontWeight: "800", color: "#1A2E1A", fontSize: 16, minWidth: 70, textAlign: "right" },
  wa: { backgroundColor: "#1FA855", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  waText: { color: "#fff", fontWeight: "800" },
});
