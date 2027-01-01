import { SaveAsMonthlyList } from "../../components/store/MonthlyList";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import QtyStepper from "../../components/store/QtyStepper";
import Seo from "../../components/store/Seo";
import StorePage from "../../components/store/StorePage";
import { COLORS } from "../../constants/store";
import { deliveryQuote, deliveryRuleText } from "../../lib/storeSettings";
import { useOrderShop } from "../../lib/orderShop";
import { NOT_ONLINE, checkoutPay } from "../../lib/checkoutPay";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useCart } from "../../lib/CartContext";
import { formatPrice, parsePrice } from "../../lib/price";
import { getCategory } from "../../lib/products";
import { photoFor } from "../../lib/catalog";
import { useLang } from "../../lib/i18n";

export default function CartScreen() {
  const { cartItems, updateQty, cartTotal, cartCount } = useCart();
  const router = useRouter();
  const { isWide } = useStoreLayout();
  // delivery rules of the shop the cart is from (Kadai Veedhi or a partner shop)
  const orderShop = useOrderShop();
  const settings = orderShop.settings;
  const { notOnline } = checkoutPay(orderShop, cartItems, "delivery");
  const { t, pName } = useLang();
  // Distance pricing is worked out at checkout (needs the address); flat fee is known now.
  const quote = deliveryQuote(settings, cartTotal, null);
  const rule = deliveryRuleText(settings);
  const delivery = cartItems.length > 0 ? quote.fee ?? 0 : 0;
  const toFree = settings.freeDeliveryAbove > 0 ? settings.freeDeliveryAbove - cartTotal : 0;
  const belowMin = settings.minOrder > 0 && cartTotal < settings.minOrder;
  const total = cartTotal + delivery;
  const savings = cartItems.reduce((sum, i) => {
    const mrp = parsePrice(i.mrp);
    const price = parsePrice(i.price);
    return sum + (mrp > price ? (mrp - price) * i.qty : 0);
  }, 0);

  if (cartItems.length === 0) {
    return (
      <StorePage>
        <Seo title="My Cart" path="/cart" noindex />
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>🛒</Text>
          <Text style={styles.emptyTitle}>{t("Your cart is empty")}</Text>
          <Text style={styles.emptySub}>{t("Add some groceries to get started.")}</Text>
          <Pressable style={styles.primaryBtn} onPress={() => router.push("/products")}>
            <Text style={styles.primaryText}>{t("Start shopping →")}</Text>
          </Pressable>
        </View>
      </StorePage>
    );
  }

  const summary = (
    <View style={[styles.card, isWide && styles.summaryWide]}>
      <Text style={styles.cardTitle}>{t("Order summary")}</Text>
      <Row label={t("Items ({n})", { n: cartCount })} value={formatPrice(cartTotal)} />
      <Row
        label={t("Delivery fee")}
        value={quote.mode === "unknown" ? t("₹{rate}/km · at checkout", { rate: rule.perKm }) : delivery === 0 ? t("FREE") : formatPrice(delivery)}
        highlight={quote.fee === 0}
      />
      {toFree > 0 ? <Text style={styles.freeHint}>{t("Add {amount} more for free delivery 🚚", { amount: formatPrice(toFree) })}</Text> : null}
      {savings > 0 && <Row label={t("You save")} value={`− ${formatPrice(savings)}`} highlight />}
      <View style={styles.divider} />
      <Row label={t("Total")} value={formatPrice(total)} bold />
      <Pressable
        style={({ hovered }) => [styles.primaryBtn, { marginTop: 16 }, hovered && { opacity: 0.92 }, (belowMin || notOnline) && { opacity: 0.5 }]}
        onPress={() => router.push("/checkout")}
        disabled={belowMin || notOnline}
      >
        <Text style={styles.primaryText}>{t("Proceed to checkout · {total}", { total: formatPrice(total) })}</Text>
      </Pressable>
      {belowMin ? (
        <Text style={styles.minHint}>{t("Minimum order is {min} - add {more} more to check out.", { min: formatPrice(settings.minOrder), more: formatPrice(settings.minOrder - cartTotal) })}</Text>
      ) : (
        <Text style={styles.note}>{t("Choose your delivery slot on the next step.")}</Text>
      )}
      <View style={{ marginTop: 12 }}>
        <SaveAsMonthlyList items={cartItems} />
      </View>
    </View>
  );

  return (
    <StorePage>
      <Seo title="My Cart" path="/cart" noindex />
      <Text style={styles.title}>{t("My Cart")}</Text>
      <Text style={styles.sub}>
        {t(cartCount > 1 ? "{n} items" : "{n} item", { n: cartCount })}
      </Text>
      {orderShop.partner ? (
        <Pressable nativeID="cart-shop" onPress={() => router.push({ pathname: "/shop", params: { id: orderShop.shopId } })} style={styles.shopBar}>
          <Text style={styles.shopBarText}>
            🏪 {t("From")} <Text style={{ fontWeight: "800" }}>{orderShop.shopName}</Text>
          </Text>
          <Text style={styles.shopBarLink}>{t("Add more")} ›</Text>
        </Pressable>
      ) : null}
      {orderShop.mixed ? (
        <Text nativeID="cart-mixed" style={styles.shopMixed}>🚚 {t("Items from different shops - Kadai Veedhi collects them and delivers everything together.")}</Text>
      ) : null}
      {notOnline ? <Text style={styles.shopWarn} nativeID="not-online">⚠️ {t(NOT_ONLINE)}</Text> : null}
      {orderShop.unavailable || orderShop.closed ? (
        <Text style={styles.shopWarn}>
          ⚠️ {t("{shop} is not taking orders right now. Please try again later or order from another shop.", { shop: (orderShop.notTakingNames.length ? orderShop.notTakingNames.join(", ") : orderShop.shopName) || t("This shop") })}
        </Text>
      ) : null}

      <View style={[styles.layout, isWide && styles.layoutWide]}>
        <View style={[styles.card, { padding: 0 }, isWide && { flex: 1 }]}>
          {cartItems.map((item, i) => {
            const price = parsePrice(item.price);
            const mrp = parsePrice(item.mrp);
            return (
              <View key={item.id} style={[styles.item, i > 0 && styles.itemBorder]}>
                <Pressable
                  onPress={() =>
                    item.shopId
                      ? router.push({ pathname: "/shop", params: { id: item.shopId } })
                      : router.push({ pathname: "/product-detail", params: { id: item.productId || String(item.id).split("__")[0] } })
                  }
                  style={[styles.thumb, { backgroundColor: getCategory(item.category)?.color || COLORS.greenSoft }]}
                >
                  {photoFor(item) ? (
                    <Image source={photoFor(item)} style={styles.thumbImg} contentFit="cover" />
                  ) : (
                    <Text style={{ fontSize: 30 }}>{item.emoji || "🛒"}</Text>
                  )}
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {pName(item)}
                  </Text>
                  <Text style={styles.itemUnit}>
                    {item.unit} · {t("{price} each", { price: formatPrice(price) })}
                  </Text>
                  {orderShop.mixed && item.shopId ? <Text style={styles.itemShop}>🏪 {item.shopName}</Text> : null}
                  <View style={styles.itemPriceRow}>
                    <Text style={styles.itemPrice}>{formatPrice(price * item.qty)}</Text>
                    {mrp > price && <Text style={styles.itemMrp}>{formatPrice(mrp * item.qty)}</Text>}
                  </View>
                </View>
                <QtyStepper qty={item.qty} onIncrease={() => updateQty(item.id, 1)} onDecrease={() => updateQty(item.id, -1)} style={{ width: 110 }} />
              </View>
            );
          })}
        </View>
        {summary}
      </View>

      <Pressable onPress={() => router.push("/products")} style={{ marginTop: 16, alignSelf: "flex-start" }}>
        <Text style={styles.link}>{t("← Continue shopping")}</Text>
      </Pressable>
    </StorePage>
  );
}

function Row({ label, value, bold, highlight }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold && styles.rowBold]}>{label}</Text>
      <Text style={[styles.rowValue, bold && styles.rowBold, highlight && { color: COLORS.terracotta }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shopBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#F6FAF3", borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, padding: 10, marginTop: 8 },
  shopBarText: { color: COLORS.text },
  shopBarLink: { color: COLORS.terracotta, fontWeight: "800" },
  shopMixed: { backgroundColor: "#E8F1E4", color: COLORS.green, padding: 10, borderRadius: 10, marginTop: 8, fontWeight: "600" },
  itemShop: { color: "#004085", fontSize: 12, marginTop: 2 },
  shopWarn: { backgroundColor: "#FFF3CD", color: "#856404", padding: 10, borderRadius: 10, marginTop: 8 },
  title: { fontSize: 28, fontWeight: "800", color: COLORS.text },
  sub: { fontSize: 14, color: COLORS.muted, marginBottom: 16 },
  layout: { gap: 16 },
  layoutWide: { flexDirection: "row", alignItems: "flex-start", gap: 24 },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 18 },
  summaryWide: { width: 360 },
  cardTitle: { fontSize: 18, fontWeight: "800", color: COLORS.text, marginBottom: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  itemBorder: { borderTopWidth: 1, borderTopColor: COLORS.border },
  thumb: { width: 72, height: 72, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  thumbImg: { width: "100%", height: "100%" },
  itemName: { fontSize: 15, fontWeight: "700", color: COLORS.text },
  itemUnit: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  itemPriceRow: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 6 },
  itemPrice: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  itemMrp: { fontSize: 12, color: COLORS.muted, textDecorationLine: "line-through" },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  rowLabel: { fontSize: 14, color: COLORS.muted },
  rowValue: { fontSize: 14, color: COLORS.text, fontWeight: "600" },
  rowBold: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 8 },
  primaryBtn: {
    backgroundColor: COLORS.terracotta,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  freeHint: { fontSize: 12, color: COLORS.green, fontWeight: "700", marginBottom: 6 },
  minHint: { fontSize: 13, color: COLORS.danger, fontWeight: "600", textAlign: "center", marginTop: 10 },
  note: { fontSize: 12, color: COLORS.muted, textAlign: "center", marginTop: 10 },
  link: { color: COLORS.green, fontWeight: "700", fontSize: 14 },
  empty: { alignItems: "center", paddingVertical: 80, gap: 8 },
  emptyEmoji: { fontSize: 64 },
  emptyTitle: { fontSize: 22, fontWeight: "800", color: COLORS.text },
  emptySub: { fontSize: 14, color: COLORS.muted, marginBottom: 12 },
});
