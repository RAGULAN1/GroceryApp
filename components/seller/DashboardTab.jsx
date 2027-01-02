import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { fetchBills, periodRange } from "../../lib/bills";
import { expiringSoon } from "../../lib/expiry";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { shopCan, shopDelivers } from "../../lib/roles";
import { fetchListings, stockOf } from "../../lib/shops";
import { balanceOf, balanceUnpaid, notCollected } from "../../lib/pickupBalance";
import GstNotice from "./GstNotice";
import UpiNotice from "./UpiNotice";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const LOW_AT = 5; // same as My products -> "items low on stock"

/**
 * Shop screen -> 🏠 Dashboard (first page): today's and this month's sales, online orders waiting,
 * low stock and expiring items, and quick buttons. Each card shows only with the matching tick
 * (shop plan + team member's ticks), so it never shows more than the other pages.
 * onOpen(tab) opens another page of the shop screen.
 */
export default function DashboardTab({ shop, orders, onOpen }) {
  const { t } = useLang();
  const canBills = shopCan(shop, "billing") || shopCan(shop, "sales");
  const canOrders = shopCan(shop, "orders");
  const canStock = shopCan(shop, "products") || shopCan(shop, "stock");
  const [today, setToday] = useState(null);
  const [month, setMonth] = useState(null);
  const [items, setItems] = useState(null);

  useEffect(() => {
    if (!canBills) return;
    const [d0] = periodRange("today");
    const [m0] = periodRange("month");
    fetchBills(shop.id, m0)
      .then((list) => {
        const paid = list.filter((b) => b.status !== "void");
        setMonth(paid);
        setToday(paid.filter((b) => b.createdAt >= d0));
      })
      .catch(() => {
        setMonth([]);
        setToday([]);
      });
  }, [shop.id, canBills]);

  useEffect(() => {
    if (!canStock) return;
    fetchListings(shop.id, { signedIn: true })
      .then((l) => setItems(l.filter((x) => x.active !== false)))
      .catch(() => setItems([]));
  }, [shop.id, canStock]);

  const [d0] = periodRange("today");
  const [m0] = periodRange("month");
  const online = orders || [];
  const delivered = (from) => online.filter((o) => o.status === "Delivered" && o.createdAt >= from);
  const sum = (list) => list.reduce((s, x) => s + (Number(x.total) || 0), 0);
  const waiting = online.filter((o) => o.status === "Placed");
  const going = online.filter((o) => ["Processing", "Out for Delivery"].includes(o.status));
  // Tick & Pick, pickup day over: half paid but the rest not, and packed orders nobody collected
  const unpaid = canOrders ? online.filter((o) => balanceUnpaid(o, shop.closeAt)) : [];
  const left = canOrders ? online.filter((o) => notCollected(o, shop.closeAt)) : [];
  const names = (list) => list.slice(0, 3).map((o) => o.name).join(", ");
  const low = (items || []).filter((x) => stockOf(x) !== null && stockOf(x) <= LOW_AT);
  const expiring = expiringSoon(items || []);

  const todayTotal = (canBills ? sum(today || []) : 0) + (canOrders ? sum(delivered(d0)) : 0);
  const monthTotal = (canBills ? sum(month || []) : 0) + (canOrders ? sum(delivered(m0)) : 0);
  const loadingSales = (canBills && today === null) || (canOrders && orders === null);

  const Card = ({ id, emoji, title, value, sub, tab, warn }) => (
    <Pressable nativeID={id} onPress={tab ? () => onOpen(tab) : undefined} disabled={!tab} style={[styles.card, warn && styles.cardWarn]}>
      <Text style={styles.cardTitle}>
        {emoji} {title}
      </Text>
      <Text style={[styles.cardValue, warn && { color: COLORS.terracotta }]}>{value}</Text>
      {sub ? <Text style={styles.cardSub}>{sub}</Text> : null}
      {tab ? <Text style={styles.cardLink}>{t("Open")} ›</Text> : null}
    </Pressable>
  );

  const quick = [
    shopCan(shop, "billing:add") && ["billing", "🧾", t("New bill")],
    canOrders && ["orders", "📦", t("Orders")],
    shopCan(shop, "stock:add") && ["stock", "📥", t("Add stock")],
    shopCan(shop, "products") && ["products", "🛍️", t("My products")],
    shopCan(shop, "sales") && ["sales", "📊", t("Sales & bills")],
    shopCan(shop, "sales") && ["dayclose", "🌙", t("Day closing")],
  ].filter(Boolean);
  // first 5 days of a month: last month's report is ready to send (Expenses & profit -> WhatsApp)
  const monthStart = new Date().getDate() <= 5 && shopCan(shop, "sales");

  return (
    <View nativeID="shop-dashboard" style={{ gap: 12 }}>
      <Text style={styles.h1}>🏠 {t("Dashboard")}</Text>
      <UpiNotice shop={shop} onOpen={shopCan(shop, "settings") ? () => onOpen("shop") : undefined} />
      <GstNotice shop={shop} onOpen={() => onOpen("shop")} />
      {unpaid.length ? (
        <Pressable nativeID="dash-balance" onPress={() => onOpen("orders-balance")} style={[styles.card, styles.wide, styles.cardWarn]}>
          <Text style={styles.alertTitle}>⏳ {t("Balance not paid: {a}. What do you want to do?", { a: rs(unpaid.reduce((s, o) => s + balanceOf(o), 0)) })}</Text>
          <Text style={styles.cardSub}>{t("{n} Tick & Pick orders", { n: unpaid.length })} · {names(unpaid)}</Text>
          <Text style={styles.cardLink}>{t("Open")} ›</Text>
        </Pressable>
      ) : null}
      {left.length ? (
        <Pressable nativeID="dash-notcollected" onPress={() => onOpen("orders-left")} style={[styles.card, styles.wide, styles.cardWarn]}>
          <Text style={styles.alertTitle}>📦 {t("Not collected ({n})", { n: left.length })}</Text>
          <Text style={styles.cardSub}>{t("The pickup day is over. Call the customer or cancel.")} · {names(left)}</Text>
          <Text style={styles.cardLink}>{t("Open")} ›</Text>
        </Pressable>
      ) : null}
      {monthStart ? (
        <Pressable nativeID="dash-last-month" onPress={() => onOpen("profit-last")} style={[styles.card, styles.wide, { borderColor: "#FFE08A", backgroundColor: "#FFF8E1" }]}>
          <Text style={styles.cardTitle}>📊 {t("Last month's report is ready")}</Text>
          <Text style={styles.cardSub}>{t("Sales, expenses, profit and credit - open it and send it to your WhatsApp.")}</Text>
          <Text style={styles.cardLink}>{t("Open")} ›</Text>
        </Pressable>
      ) : null}
      {canBills || canOrders ? (
        <View style={styles.grid}>
          <Card
            id="dash-today"
            emoji="💰"
            title={t("Today's sales")}
            value={loadingSales ? "…" : rs(todayTotal)}
            sub={[canBills && today ? t("{n} counter bills", { n: today.length }) : "", canOrders ? t("{n} online orders delivered", { n: delivered(d0).length }) : ""].filter(Boolean).join(" · ")}
            tab={shopCan(shop, "sales") ? "sales" : ""}
          />
          <Card id="dash-month" emoji="📅" title={t("This month")} value={loadingSales ? "…" : rs(monthTotal)} sub={canBills && month ? t("{n} counter bills", { n: month.length }) : ""} tab={shopCan(shop, "sales") ? "sales" : ""} />
          {canOrders ? (
            <Card
              id="dash-orders"
              emoji="🆕"
              title={t("Online orders waiting")}
              value={orders === null ? "…" : String(waiting.length)}
              sub={t("{n} being packed or on the way", { n: going.length }) + (shopDelivers(shop) ? "" : ` · 🛍️ ${t("Tick & Pick only")}`)}
              tab="orders"
              warn={waiting.length > 0}
            />
          ) : null}
        </View>
      ) : null}
      {canStock ? (
        <View style={styles.grid}>
          <Card id="dash-low" emoji="⚠️" title={t("Low on stock")} value={items === null ? "…" : String(low.length)} sub={low.slice(0, 3).map((x) => `${x.name} (${stockOf(x)})`).join(", ")} tab={shopCan(shop, "products") ? "products" : "stock"} warn={low.length > 0} />
          <Card id="dash-expiry" emoji="⏳" title={t("Expiring soon")} value={items === null ? "…" : String(expiring.length)} sub={expiring.slice(0, 3).map((x) => x.name).join(", ")} tab={shopCan(shop, "products") ? "products" : ""} warn={expiring.length > 0} />
          <Card id="dash-items" emoji="🛒" title={t("Products")} value={items === null ? "…" : String(items.length)} tab={shopCan(shop, "products") ? "products" : ""} />
        </View>
      ) : null}
      {quick.length ? (
        <View style={styles.quick} nativeID="dash-quick">
          {quick.map(([tab, e, l]) => (
            <Pressable key={tab} nativeID={`dash-go-${tab}`} onPress={() => onOpen(tab)} style={styles.quickBtn}>
              <Text style={styles.quickText}>
                {e} {l}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!canBills && !canOrders && !canStock ? <Text style={styles.muted}>{t("Use the menu to open your pages.")}</Text> : null}
      {loadingSales && !orders ? <ActivityIndicator color={COLORS.green} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { flexGrow: 1, flexBasis: 220, backgroundColor: COLORS.white || "#fff", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border || "#e5e5e5", padding: 14, gap: 4 },
  wide: { flexGrow: 0, flexBasis: "auto" }, // a full-width box, only as tall as its text
  cardWarn: { backgroundColor: "#FFF8EC", borderColor: "#F0D78C" },
  alertTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  cardTitle: { fontSize: 13, fontWeight: "700", color: COLORS.muted || "#666" },
  cardValue: { fontSize: 26, fontWeight: "900", color: COLORS.green },
  cardSub: { fontSize: 12, color: COLORS.muted || "#666" },
  cardLink: { fontSize: 12, fontWeight: "800", color: COLORS.green, marginTop: 4 },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickBtn: { backgroundColor: COLORS.green, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16 },
  quickText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  muted: { color: COLORS.muted || "#666" },
});
