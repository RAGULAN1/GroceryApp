import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { LocationForm } from "./LocationPicker";
import { LoginWall, useLoggedIn } from "./LoginGate";
import Stars from "./Stars";
import { useShopRating } from "../../lib/shopRatings";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { shopsFor, useMyLocation } from "../../lib/location";
import { useDistrictShops } from "../../lib/market";
import { shopDeliveryLine, useApprovedShops } from "../../lib/shops";
import { shopDelivers } from "../../lib/roles";
import { NOT_ONLINE, takesOnlineOrders } from "../../lib/checkoutPay";

const LOGO = require("../../assets/images/logo-mark.png");

/** One shop in the list. */
/** "★★★★☆ (12)" for a partner shop, nothing until it has ratings. */
function ShopStars({ shopId }) {
  const r = useShopRating(shopId);
  if (!r.count) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
      <Text style={{ fontWeight: "800", color: COLORS.text }}>{r.average}</Text>
      <Stars value={r.average} count={r.count} size={13} />
    </View>
  );
}

export function ShopCard({ name, place, lines, onPress, logo, emoji = "🏪", nativeID, highlight, shopId }) {
  const { t } = useLang();
  return (
    <Pressable nativeID={nativeID} onPress={onPress} style={({ hovered }) => [styles.card, highlight && styles.cardKv, hovered && styles.cardHover]}>
      <View style={styles.logo}>{logo ? <Image source={logo} style={{ width: 52, height: 52 }} contentFit="contain" /> : <Text style={{ fontSize: 30 }}>{emoji}</Text>}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {place ? <Text style={styles.place}>📍 {place}</Text> : null}
        {shopId ? <ShopStars shopId={shopId} /> : null}
        {lines.filter(Boolean).map((l) => (
          <Text key={l} style={styles.line}>
            {l}
          </Text>
        ))}
      </View>
      <Text style={styles.go}>{t("Shop")} ›</Text>
    </Pressable>
  );
}

/**
 * After choosing District & Place: on top "Kadai Veedhi - all shops in <district>" (every live shop's
 * products in the district, Kadai Veedhi delivers), then the live shops that deliver to the place.
 */
export function NearbyShops({ limit }) {
  const router = useRouter();
  const { t } = useLang();
  const loc = useMyLocation();
  const shops = useApprovedShops();
  // "All shops" = Full Pack shops only (Billing Pack shops: Tick & Pick at their own page)
  const districtAll = useDistrictShops();
  const district = districtAll ? districtAll.filter(shopDelivers) : districtAll;

  if (loc === undefined) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;
  if (!loc) return <LocationForm />;
  if (shops === null || district === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;

  const near = shopsFor(shops, loc);
  const shown = limit ? near.slice(0, limit) : near;
  const fee = (n) => (Number(n) > 0 ? `₹${Number(n)} ${t("delivery")}` : t("Free delivery"));

  return (
    <View style={{ gap: 10 }}>
      {district.length ? (
        <ShopCard
          nativeID="shop-kv"
          highlight
          logo={LOGO}
          name="Kadai Veedhi"
          place={t("All shops in {district}", { district: loc.district })}
          lines={[t("Products of {n} live shops in one place · Kadai Veedhi delivers", { n: district.length })]}
          onPress={() => router.push("/products")}
        />
      ) : null}
      {near.length ? <Text style={styles.listTitle}>{t("Shops in {area}", { area: loc.area })}</Text> : null}
      {shown.map((s) => (
        <ShopCard
          key={s.id}
          nativeID={`shop-${s.id}`}
          shopId={s.id}
          name={s.shopName}
          place={[s.area, s.district].filter(Boolean).join(", ")}
          lines={!takesOnlineOrders(s) ? [`🔒 ${t(NOT_ONLINE)}`] : shopDelivers(s) ? [
            `${s.deliveryTime ? `⏱ ${s.deliveryTime}  ·  ` : ""}${fee(s.deliveryFee === "" || s.deliveryFee == null ? 30 : s.deliveryFee)}${Number(s.minOrder) > 0 ? `  ·  ${t("Min order")} ₹${Number(s.minOrder)}` : ""}`,
            shopDeliveryLine(s, t),
          ] : [`🛍️ ${t("Tick & Pick only")} · ${t("Collect from the shop. No delivery charge.")}`]}
          onPress={() => router.push({ pathname: "/shop", params: { id: s.id } })}
        />
      ))}
      {near.length === 0 && district.length === 0 ? (
        <View style={styles.none} nativeID="no-shops">
          <Text style={styles.noneTitle}>{t("No live shops in {area} now", { area: loc.area })}</Text>
          <Text style={styles.noneText}>{t("Shops may be closed now. Please try later or choose another place.")}</Text>
        </View>
      ) : near.length === 0 ? (
        <Text style={styles.noneText}>{t("No shop in {area} is live now. Use Kadai Veedhi above to buy from shops in {district}.", { area: loc.area, district: loc.district })}</Text>
      ) : null}
      {limit && near.length > limit ? (
        <Pressable onPress={() => router.push("/shops")} style={styles.more}>
          <Text style={styles.moreText}>{t("See all {n} shops", { n: near.length })} ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** While a shop-only page waits: choose District & Place, or a spinner. */
export function ShopViewWait({ state }) {
  if (state === "place") return <LocationForm />;
  return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 40 }} />;
}

/** Home: Login / Sign up first, then District & Place, then the shops. */
export function StartShopping() {
  const loggedIn = useLoggedIn();
  const loc = useMyLocation();
  if (loggedIn === null || loc === undefined) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;
  if (!loggedIn) return <LoginWall home />;
  if (!loc) return <LocationForm />;
  return <NearbyShops />;
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  cardKv: { borderColor: COLORS.green, backgroundColor: "#F6FAF3" },
  cardHover: { borderColor: COLORS.terracotta },
  logo: { width: 60, height: 60, borderRadius: 12, backgroundColor: "#FCFAEE", alignItems: "center", justifyContent: "center" },
  name: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  place: { color: COLORS.muted, marginTop: 1 },
  line: { color: COLORS.text, fontSize: 13, marginTop: 2 },
  go: { color: COLORS.terracotta, fontWeight: "800" },
  none: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 18, alignItems: "center" },
  noneTitle: { fontWeight: "800", color: COLORS.text, fontSize: 16, textAlign: "center" },
  noneText: { color: COLORS.muted, marginTop: 4, textAlign: "center" },
  listTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text, marginTop: 4 },
  more: { alignSelf: "center", padding: 8 },
  moreText: { color: COLORS.terracotta, fontWeight: "800" },
});
