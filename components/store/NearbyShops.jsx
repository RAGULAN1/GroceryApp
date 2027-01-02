import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { LocationForm } from "./LocationPicker";
import { LoginWall, useLoggedIn } from "./LoginGate";
import Stars from "./Stars";
import { useShopRating } from "../../lib/shopRatings";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { shopsFor, useMyLocation } from "../../lib/location";
import { useDistrictShops } from "../../lib/market";
import { DEFAULT_TYPE, inAllShops, shopTypeInfo, typeKey, useShopTypes } from "../../lib/shopTypes";
import { shopDeliveryLine, useApprovedShops } from "../../lib/shops";
import { shopDelivers } from "../../lib/roles";
import { NOT_ONLINE, takesOnlineOrders } from "../../lib/checkoutPay";

const LOGO = require("../../assets/images/logo-mark.png");

let chosenType = ""; // the type the buyer tapped last, kept while they look into a shop and come back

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
 * Type buttons (Grocery, Hotel ...) show only when this place has more than one type of shop.
 */
export function NearbyShops({ limit }) {
  const router = useRouter();
  const { t, lang } = useLang();
  const loc = useMyLocation();
  const shops = useApprovedShops();
  const [picked, setPicked] = useState(chosenType);
  const types = useShopTypes(!!shops?.some((s) => (s.shopType || DEFAULT_TYPE) !== DEFAULT_TYPE)); // only groceries: nothing to load
  // "All shops" = Full Pack grocery shops only (Billing Pack shops: Tick & Pick at their own page)
  const districtAll = useDistrictShops();
  const district = districtAll ? districtAll.filter(inAllShops) : districtAll;

  if (loc === undefined) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;
  if (!loc) return <LocationForm />;
  if (shops === null || district === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;

  const nearAll = shopsFor(shops, loc);
  const typeIn = (s) => shopTypeInfo(s, types);
  const typeName = (x) => (lang === "ta" && x.nameTa) || x.name;
  const here = new Map(nearAll.map((s) => [typeIn(s).id, typeIn(s)]));
  if (district.length && ![...here.keys()].some((id) => typeKey(id) === "grocery")) here.set(DEFAULT_TYPE, shopTypeInfo(null, types));
  const buttons = here.size > 1 ? [...here.values()].sort((a, b) => a.order - b.order) : [];
  const type = buttons.some((x) => x.id === picked) ? picked : "";
  const near = type ? nearAll.filter((s) => typeIn(s).id === type) : nearAll;
  const showAll = district.length > 0 && (!type || typeKey(type) === "grocery");
  const pick = (id) => {
    chosenType = id;
    setPicked(id);
  };
  const shown = limit ? near.slice(0, limit) : near;
  const fee = (n) => (Number(n) > 0 ? `₹${Number(n)} ${t("delivery")}` : t("Free delivery"));

  return (
    <View style={{ gap: 10 }}>
      {buttons.length ? (
        <View style={styles.types} nativeID="shop-types">
          {[{ id: "", emoji: "🛍️", name: t("All") }, ...buttons].map((x) => (
            <Pressable key={x.id || "all"} nativeID={`pick-${x.id || "all"}`} onPress={() => pick(x.id)} accessibilityRole="radio" aria-checked={type === x.id} style={[styles.type, type === x.id && styles.typeOn]}>
              <Text style={[styles.typeText, type === x.id && { color: "#fff" }]}>
                {x.emoji} {typeName(x)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {showAll ? (
        <ShopCard
          nativeID="shop-kv"
          highlight
          logo={LOGO}
          name="Kadai Veedhi"
          place={t(buttons.length ? "All grocery shops in {district}" : "All shops in {district}", { district: loc.district })}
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
          emoji={buttons.length ? typeIn(s).emoji : undefined}
          place={`${[s.area, s.district].filter(Boolean).join(", ")}${buttons.length ? `  ·  ${typeName(typeIn(s))}` : ""}`}
          lines={!takesOnlineOrders(s) ? [`🔒 ${t(NOT_ONLINE)}`] : shopDelivers(s) ? [
            `${s.deliveryTime ? `⏱ ${s.deliveryTime}  ·  ` : ""}${fee(s.deliveryFee === "" || s.deliveryFee == null ? 30 : s.deliveryFee)}${Number(s.minOrder) > 0 ? `  ·  ${t("Min order")} ₹${Number(s.minOrder)}` : ""}`,
            shopDeliveryLine(s, t),
          ] : [`🛍️ ${t("Tick & Pick only")} · ${t("Collect from the shop. No delivery charge.")}`]}
          onPress={() => router.push({ pathname: "/shop", params: { id: s.id } })}
        />
      ))}
      {near.length === 0 && !showAll ? (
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
  types: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  type: { borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, maxWidth: "100%" },
  typeOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  typeText: { fontWeight: "700", color: COLORS.text },
  noneTitle: { fontWeight: "800", color: COLORS.text, fontSize: 16, textAlign: "center" },
  noneText: { color: COLORS.muted, marginTop: 4, textAlign: "center" },
  listTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text, marginTop: 4 },
  more: { alignSelf: "center", padding: 8 },
  moreText: { color: COLORS.terracotta, fontWeight: "800" },
});
