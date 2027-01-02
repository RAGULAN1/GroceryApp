import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { fetchBills, periodRange } from "../../lib/bills";
import { fetchListings, stockOf } from "../../lib/shops";
import { linesOf } from "../../lib/comboLines";
import { useLang } from "../../lib/i18n";
import ExportButtons from "../admin/ExportButtons";
import { RESUME_EVENT } from "../store/AppRefresher";
import { formatPrice, parsePrice } from "../../lib/price";

const PERIODS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "Last 7 days"],
  ["month", "This month"],
];
const LOW = 5;
const num = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
// online orders count once the shop accepts them (that is when the stock goes down)
const ACCEPTED = ["Processing", "Out for Delivery", "Delivered"];

/**
 * Shop -> Reports -> 📦 Stock report: the live stock in the shop now (refreshes every 30 seconds)
 * and every product with how many were sold in the period (counter bills + accepted online orders).
 */
const LIVE_MS = 30000;
const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const clock = (d) => (d ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "");
export default function StockReport({ shop, orders }) {
  const { t } = useLang();
  const [period, setPeriod] = useState("today");
  const [list, setList] = useState(null);
  const [bills, setBills] = useState(null);
  const [show, setShow] = useState("all");
  const [q, setQ] = useState("");
  const [updated, setUpdated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [from, to] = periodRange(period);

  // live: products (stock) + bills again every 30 seconds, and when the app comes back to the front
  const load = useCallback(async () => {
    setBusy(true);
    const [l, b] = await Promise.all([fetchListings(shop.id, { signedIn: true }).catch(() => null), fetchBills(shop.id, from, to).catch(() => null)]);
    setList((old) => l || old || []);
    setBills((old) => b || old || []);
    setUpdated(new Date());
    setBusy(false);
  }, [shop.id, from, to]);
  useEffect(() => {
    setBills(null);
    load();
    const timer = setInterval(load, LIVE_MS);
    const again = () => load();
    if (typeof window !== "undefined") window.addEventListener(RESUME_EVENT, again);
    return () => {
      clearInterval(timer);
      if (typeof window !== "undefined") window.removeEventListener(RESUME_EVENT, again);
    };
  }, [load]);

  const inRange = (iso) => iso && iso >= from && (!to || iso < to);
  const sold = {}; // listing id -> { counter, online }
  const add = (id, k, qty) => {
    if (!id) return;
    const r = (sold[id] ||= { counter: 0, online: 0 });
    r[k] += Number(qty) || 0;
  };
  (bills || []).filter((b) => b.status !== "void").forEach((b) => b.items.forEach((i) => add(i.listingId, "counter", i.qty)));
  (orders || [])
    .filter((o) => inRange(o.createdAt) && ACCEPTED.includes(o.status))
    .forEach((o) => linesOf(o.items).forEach((i) => add(i.listingId, "online", i.qty)));

  const rows = (list || [])
    .filter((x) => x.active !== false)
    .map((x) => {
      const s = sold[x.id] || { counter: 0, online: 0 };
      const left = stockOf(x);
      const price = parsePrice(x.price) || 0;
      return { ...x, counter: num(s.counter), online: num(s.online), total: num(s.counter + s.online), left: left === null ? null : num(left), value: left === null || left <= 0 ? 0 : Math.round(left * price * 100) / 100 };
    })
    .sort((a, b) => b.total - a.total || String(a.name).localeCompare(String(b.name)));
  const state = (r) => (r.left === null ? "none" : r.left <= 0 ? "out" : r.left <= LOW ? "low" : "ok");
  const counts = {
    all: rows.length,
    instock: rows.filter((r) => state(r) === "ok" || state(r) === "low").length,
    sold: rows.filter((r) => r.total > 0).length,
    low: rows.filter((r) => state(r) === "low").length,
    out: rows.filter((r) => state(r) === "out").length,
  };
  const sq = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (show === "all" || (show === "sold" ? r.total > 0 : show === "instock" ? state(r) === "ok" || state(r) === "low" : state(r) === show)) && (!sq || String(r.name).toLowerCase().includes(sq) || String(r.nameTa || "").includes(q.trim())),
  );
  const totalSold = num(rows.reduce((s, r) => s + r.total, 0));
  const units = num(rows.reduce((s, r) => s + (r.left > 0 ? r.left : 0), 0));
  const stockValue = rows.reduce((s, r) => s + r.value, 0);
  const counted = rows.filter((r) => r.left !== null).length;
  const periodText = t(PERIODS.find(([k]) => k === period)?.[1] || "");
  const leftText = (r) => (r.left === null ? t("Not counted") : `${r.left}`);

  return (
    <View style={{ gap: 12 }} nativeID="stock-report">
      <Text style={styles.h2}>📦 {t("Stock report")}</Text>

      <View style={styles.liveCard} nativeID="stock-live">
        <View style={styles.liveHead}>
          <Text style={styles.liveTitle}>🟢 {t("Live stock in the shop")}</Text>
          <Pressable nativeID="stock-refresh" onPress={load} disabled={busy} style={styles.refresh}>
            {busy ? <ActivityIndicator size="small" color={COLORS.green} /> : <Text style={styles.refreshText}>↻</Text>}
          </Pressable>
        </View>
        <Text style={styles.mu}>{t("Updates by itself every 30 seconds. Last updated {time}.", { time: clock(updated) })}</Text>
        <View style={styles.grid}>
          <Cell label={t("Products in stock")} value={`${counts.instock} / ${counted}`} />
          <Cell label={t("Units in the shop")} value={`${units}`} />
          <Cell label={t("Stock value")} value={rs(stockValue)} />
        </View>
      </View>

      <View style={styles.row}>
        {PERIODS.map(([k, l]) => (
          <Pressable key={k} nativeID={`stock-period-${k}`} onPress={() => setPeriod(k)} style={[styles.chip, period === k && styles.chipOn]}>
            <Text style={[styles.chipText, period === k && { color: "#fff" }]}>{t(l)}</Text>
          </Pressable>
        ))}
      </View>
      {list === null || bills === null ? <ActivityIndicator color={COLORS.green} /> : null}
      <View style={styles.grid} nativeID="stock-grid">
        <Cell big label={`${t("Sold")} · ${periodText}`} value={`${totalSold}`} />
        <Cell label={t("Products sold")} value={`${counts.sold} / ${counts.all}`} />
        <Cell label={`⚠️ ${t("Low stock")} (≤${LOW})`} value={`${counts.low}`} warn={counts.low > 0} />
        <Cell label={`❌ ${t("Out of stock")}`} value={`${counts.out}`} warn={counts.out > 0} />
      </View>

      <View style={styles.card}>
        <View style={styles.row}>
          {[
            ["all", t("All")],
            ["instock", t("In stock")],
            ["sold", t("Sold")],
            ["low", t("Low stock")],
            ["out", t("Out of stock")],
          ].map(([k, l]) => (
            <Pressable key={k} nativeID={`stock-show-${k}`} onPress={() => setShow(k)} style={[styles.chip, show === k && styles.chipOn]}>
              <Text style={[styles.chipText, show === k && { color: "#fff" }]}>
                {l} ({counts[k]})
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput value={q} onChangeText={setQ} placeholder={t("Search my products")} placeholderTextColor="#9AA096" style={styles.input} />
        <ExportButtons
          id="shop-stock"
          title={`${shop.shopName} - Stock report`}
          note={periodText}
          head={["Product", "Pack", "Sold at counter", "Sold online", "Sold total", "Stock left", "Price (Rs)", "Stock value (Rs)"]}
          rows={() => shown.map((r) => [r.name, r.unit, r.counter, r.online, r.total, r.left === null ? "Not counted" : r.left, parsePrice(r.price) || 0, r.value])}
        />
        <View style={[styles.tr, styles.th]}>
          {[t("Product"), t("Shop counter"), t("Online"), t("Sold"), t("Stock left"), t("Value")].map((h, i) => (
            <Text key={h} style={[styles.td, i === 0 && styles.tdFirst, { fontWeight: "800" }]}>
              {h}
            </Text>
          ))}
        </View>
        {list && !shown.length ? <Text style={styles.mu}>{t("No products here.")}</Text> : null}
        {shown.map((r) => {
          const st = state(r);
          return (
            <View key={r.id} nativeID={`stock-row-${r.id}`} style={styles.tr}>
              <View style={[styles.tdFirst, { flex: 1.8 }]}>
                <Text style={{ fontWeight: "700", color: COLORS.text }}>{r.name}</Text>
                {r.unit ? <Text style={styles.mu}>{r.unit}</Text> : null}
              </View>
              <Text style={styles.td}>{r.counter}</Text>
              <Text style={styles.td}>{r.online}</Text>
              <Text style={[styles.td, { fontWeight: "800" }]}>{r.total}</Text>
              <Text style={[styles.td, { fontWeight: "800", color: st === "out" ? COLORS.danger : st === "low" ? "#B26A00" : st === "none" ? COLORS.muted : "#155724" }]}>
                {leftText(r)}
                {st === "out" ? " ❌" : st === "low" ? " ⚠️" : ""}
              </Text>
              <Text style={styles.td}>{r.left === null ? "-" : rs(r.value)}</Text>
            </View>
          );
        })}
        <Text style={styles.mu}>{t("Online orders count after you accept them. \"Not counted\" = stock is not counted for this product (set it in My products → Stock).")}</Text>
      </View>
    </View>
  );
}

function Cell({ label, value, big, warn }) {
  return (
    <View style={[styles.cell, big && { backgroundColor: COLORS.green }, warn && { borderColor: "#E8A1A8", backgroundColor: "#FDF0F1" }]}>
      <Text style={[styles.cellLabel, big && { color: "#CFE0C8" }]}>{label}</Text>
      <Text style={[styles.cellValue, big && { color: "#fff", fontSize: 24 }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  h2: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexGrow: 1, minWidth: 150, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 12 },
  cellLabel: { color: COLORS.muted, fontSize: 13 },
  cellValue: { color: COLORS.text, fontSize: 20, fontWeight: "800", marginTop: 2 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 10, fontSize: 14, color: COLORS.text, backgroundColor: "#FAFAF7" },
  mu: { color: COLORS.muted, fontSize: 12 },
  tr: { flexDirection: "row", alignItems: "center", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "#f1f1f1" },
  th: { borderBottomColor: "#ddd" },
  td: { flex: 1, fontSize: 13, textAlign: "right", color: COLORS.text },
  tdFirst: { flex: 1.8, textAlign: "left" },
  liveCard: { backgroundColor: "#F1F8EE", borderRadius: 14, borderWidth: 1, borderColor: "#B9D8B0", padding: 14, gap: 8 },
  liveHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  liveTitle: { fontSize: 16, fontWeight: "800", color: "#155724" },
  refresh: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, width: 36, height: 36, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.white },
  refreshText: { fontSize: 18, fontWeight: "800", color: COLORS.green },
});
