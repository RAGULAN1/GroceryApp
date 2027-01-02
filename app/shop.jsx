import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ProductGrid } from "../components/store/ProductGrid";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useHydrated } from "../hooks/use-store-layout";
import { SellerScreen } from "./seller";
import { useLang } from "../lib/i18n";
import { DEFAULT_TYPE, shopTypeInfo, useShopTypes } from "../lib/shopTypes";
import { useMyLocation } from "../lib/location";
import { useShopRating } from "../lib/shopRatings";
import Stars from "../components/store/Stars";
import { NOT_ONLINE, takesOnlineOrders } from "../lib/checkoutPay";
import { couponText, fetchShopOffers } from "../lib/coupons";
import { fetchActiveCombos } from "../lib/shopCombos";
import ShopCombos from "../components/store/ShopCombos";
import { shopDeliveryLine, isShopOpen, fetchListings, fetchShop, listingToProduct, shopAreas, shopDeliversTo } from "../lib/shops";

/** /shop?id=<shopId> - one partner shop and its products. */
/**
 * /shop has two uses:
 *  - /shop?id=<shop>  -> buyers see that shop's products (links shared on WhatsApp keep working)
 *  - /shop (no id)     -> the Shop app for shop owners (orders, billing, products) - see app/seller.jsx
 * The page is built without the address bar, so it waits until the browser is ready to choose.
 */
export default function ShopRoute() {
  const params = useLocalSearchParams();
  const hydrated = useHydrated();
  if (!hydrated) return <ActivityIndicator color={COLORS.green} style={{ marginTop: 60 }} />;
  return params.id ? <ShopScreen /> : <SellerScreen />;
}

function ShopScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { t, catName, lang } = useLang();
  const loc = useMyLocation();
  const [shop, setShop] = useState(undefined); // undefined = loading, null = not found
  const [items, setItems] = useState([]);
  const [offers, setOffers] = useState([]);
  const [combos, setCombos] = useState([]);
  const [listings, setListings] = useState([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const rating = useShopRating(shop?.id);
  const typed = !!shop && (shop.shopType || DEFAULT_TYPE) !== DEFAULT_TYPE; // a grocery shop's page stays as it was
  const type = shopTypeInfo(shop, useShopTypes(typed));

  useEffect(() => {
    if (!id) return;
    let alive = true;
    (async () => {
      const s = await fetchShop(String(id)).catch(() => null);
      if (!alive) return;
      setShop(s);
      if (s) {
        fetchShopOffers(s.id).then((l) => alive && setOffers(l), () => {});
        fetchActiveCombos(s.id).then((l) => alive && setCombos(l), () => {});
        const list = await fetchListings(s.id).catch(() => []);
        if (alive) setListings(list);
        if (alive) setItems(list.filter((l) => l.active !== false).map((l) => listingToProduct(l, s)));
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const cats = useMemo(() => [...new Set(items.map((p) => p.category))].sort(), [items]);
  const shown = items.filter(
    (p) =>
      (!cat || p.category === cat) &&
      (!q.trim() || `${p.name} ${p.nameTa}`.toLowerCase().includes(q.trim().toLowerCase())),
  );

  let body;
  if (shop === undefined) body = <ActivityIndicator color={COLORS.green} style={{ marginVertical: 40 }} />;
  else if (!shop)
    body = (
      <View style={styles.card}>
        <Text style={styles.h2}>{t("Shop not found")}</Text>
        <Text style={styles.muted}>{t("This shop is not available now.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.replace("/shops")}>
          <Text style={styles.btnText}>{t("See shops near you")}</Text>
        </Pressable>
      </View>
    );
  else {
    const notOnline = !takesOnlineOrders(shop); // Tick & Pick only, but no UPI ID to pay to
    const closed = !isShopOpen(shop) || notOnline;
    const notHere = loc && !shopDeliversTo(shop, loc.district, loc.area);
    const fee = Number(shop.deliveryFee === "" || shop.deliveryFee == null ? 30 : shop.deliveryFee);
    body = (
      <>
        <View style={styles.head}>
          <Text style={styles.title}>{shop.shopName}</Text>
          {typed ? <Text nativeID="shop-type" style={styles.headLine}>{type.emoji} {(lang === "ta" && type.nameTa) || type.name}</Text> : null}
          <Text style={styles.headLine}>📍 {[shop.area, shop.district].filter(Boolean).join(", ")}</Text>
          <Text style={styles.headLine}>
            {shop.deliveryTime ? `⏱ ${shop.deliveryTime}  ·  ` : ""}
            {fee > 0 ? `₹${fee} ${t("delivery")}` : t("Free delivery")}
            {Number(shop.freeDeliveryAbove) > 0 ? `  ·  ${t("Free above ₹{n}", { n: Number(shop.freeDeliveryAbove) })}` : ""}
            {Number(shop.minOrder) > 0 ? `  ·  ${t("Min order")} ₹${Number(shop.minOrder)}` : ""}
          </Text>
          <Text style={styles.headLine}>{shopDeliveryLine(shop, t)}</Text>
          {rating.count ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }} nativeID="shop-rating">
              <Text style={{ color: "#fff", fontWeight: "800" }}>{rating.average}</Text>
              <Stars value={rating.average} count={rating.count} size={15} />
            </View>
          ) : null}
          {shop.about ? <Text style={styles.about}>{shop.about}</Text> : null}
        </View>
        {notOnline ? <Text style={styles.warn} nativeID="not-online">🔒 {t(NOT_ONLINE)}</Text> : closed ? <Text style={styles.warn}>🔒 {t("This shop is closed now. You can look, but orders are not taken.")}</Text> : null}
        {notHere ? (
          <Text style={styles.warn}>
            ⚠️ {t("This shop does not deliver to {area}. It delivers to: {list}", { area: loc.area, list: shopAreas(shop).map((d) => d.areas.join(", ")).join("; ") })}
          </Text>
        ) : null}
        {offers.length ? (
          <View style={styles.offers} nativeID="shop-offers">
            <Text style={styles.offerHead}>🎟️ {t("Coupons of this shop - type the code at checkout")}</Text>
            {offers.map((c) => (
              <Text key={c.code} style={styles.offer} nativeID={`offer-${c.code}`}>
                <Text style={styles.offerCode}>{c.code}</Text>  {couponText(c, t)}
              </Text>
            ))}
          </View>
        ) : null}
        {combos.length ? (
          <View pointerEvents={closed ? "none" : "auto"} style={closed && { opacity: 0.5 }}>
            <ShopCombos shop={shop} combos={combos} listings={listings} />
          </View>
        ) : null}
        <TextInput value={q} onChangeText={setQ} placeholder={t("Search in this shop")} placeholderTextColor="#9AA096" style={styles.search} />
        {cats.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {["", ...cats].map((c) => (
              <Pressable key={c || "all"} onPress={() => setCat(c)} style={[styles.chip, cat === c && styles.chipOn]}>
                <Text style={[styles.chipText, cat === c && { color: "#fff" }]}>{c ? catName(c) : t("All")}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {items.length === 0 ? (
          <Text style={styles.muted}>{t("This shop has not added products yet.")}</Text>
        ) : shown.length === 0 ? (
          <Text style={styles.muted}>{t("No products match.")}</Text>
        ) : (
          <View pointerEvents={closed ? "none" : "auto"} style={closed && { opacity: 0.5 }}>
            <ProductGrid products={shown} />
          </View>
        )}
        {rating.list.some((r) => r.comment) ? (
          <View style={styles.reviews} nativeID="shop-reviews">
            <Text style={styles.h2}>{t("What customers say")}</Text>
            {rating.list
              .filter((r) => r.comment)
              .slice(0, 10)
              .map((r) => (
                <View key={r.id} style={styles.review}>
                  <Stars value={r.stars} size={13} />
                  <Text style={styles.reviewText}>{r.comment}</Text>
                  <Text style={styles.reviewBy}>
                    - {r.name || t("Customer")}, {new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </Text>
                </View>
              ))}
          </View>
        ) : null}
      </>
    );
  }

  return (
    <StorePage backFallback="/shops">
      <Seo title={shop?.shopName || "Shop"} path="/shop" noindex />
      <View style={styles.wrap}>{body}</View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 12, gap: 12 },
  head: { backgroundColor: COLORS.green, borderRadius: 16, padding: 18, gap: 3 },
  title: { color: "#fff", fontSize: 24, fontWeight: "800" },
  headLine: { color: "#E3EBDD", fontSize: 14 },
  about: { color: "#F7C98B", marginTop: 6 },
  warn: { backgroundColor: "#FFF3CD", color: "#856404", padding: 12, borderRadius: 10, fontWeight: "600" },
  offers: { backgroundColor: "#FFF8E1", borderColor: "#F0D48A", borderWidth: 1, borderStyle: "dashed", borderRadius: 12, padding: 12, gap: 6 },
  offerHead: { color: COLORS.text, fontWeight: "800" },
  offer: { color: COLORS.text, lineHeight: 21 },
  offerCode: { color: COLORS.terracotta, fontWeight: "800" },
  search: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: COLORS.white, fontSize: 15 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "600" },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 18, alignItems: "center" },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted, textAlign: "center", marginVertical: 10 },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 18, marginTop: 12 },
  btnText: { color: "#fff", fontWeight: "800" },
  reviews: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 10, marginTop: 8 },
  review: { gap: 3, borderTopWidth: 1, borderTopColor: "#F0ECE2", paddingTop: 8 },
  reviewText: { color: COLORS.text, lineHeight: 20 },
  reviewBy: { color: COLORS.muted, fontSize: 12 },
});
