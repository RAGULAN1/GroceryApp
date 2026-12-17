import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { LocationForm } from "./LocationPicker";
import ShopModeChoice from "./ShopModeChoice";
import Stars from "./Stars";
import { useShopRating } from "../../lib/shopRatings";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { kvDeliversTo, shopsFor, useMyLocation } from "../../lib/location";
import { DELIVERY_MODES, useApprovedShops } from "../../lib/shops";
import { useStoreSettings } from "../../lib/storeSettings";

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

/** List of Kadai Veedhi + partner shops that deliver to the customer's chosen area. */
export function NearbyShops({ limit }) {
  const router = useRouter();
  const { t } = useLang();
  const settings = useStoreSettings();
  const loc = useMyLocation();
  const shops = useApprovedShops();

  if (loc === undefined) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;
  if (!loc) return <LocationForm />;
  if (shops === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;

  const kv = kvDeliversTo(settings, loc);
  const near = shopsFor(shops, loc);
  const shown = limit ? near.slice(0, limit) : near;
  const fee = (n) => (Number(n) > 0 ? `₹${Number(n)} ${t("delivery")}` : t("Free delivery"));

  return (
    <View style={{ gap: 10 }}>
      {kv ? (
        <ShopCard
          nativeID="shop-kv"
          highlight
          logo={LOGO}
          name="Kadai Veedhi"
          place={t("Our own store")}
          lines={[`⏱ ${settings.deliveryTime || ""}  ·  ${fee(settings.deliveryFee)}`, t("400+ products · combo offers")]}
          onPress={() => router.push("/products")}
        />
      ) : null}
      {shown.map((s) => (
        <ShopCard
          key={s.id}
          nativeID={`shop-${s.id}`}
          shopId={s.id}
          name={s.shopName}
          place={[s.area, s.district].filter(Boolean).join(", ")}
          lines={[
            `${s.deliveryTime ? `⏱ ${s.deliveryTime}  ·  ` : ""}${fee(s.deliveryFee === "" || s.deliveryFee == null ? 30 : s.deliveryFee)}${Number(s.minOrder) > 0 ? `  ·  ${t("Min order")} ₹${Number(s.minOrder)}` : ""}`,
            s.defaultDelivery === "kadai" ? `🚚 ${t("Delivered by Kadai Veedhi")}` : `🛵 ${t(DELIVERY_MODES.self.short)}`,
          ]}
          onPress={() => router.push({ pathname: "/shop", params: { id: s.id } })}
        />
      ))}
      {!kv && near.length === 0 ? (
        <View style={styles.none}>
          <Text style={styles.noneTitle}>{t("No shop delivers to {area} yet", { area: loc.area })}</Text>
          <Text style={styles.noneText}>{t("We are adding shops every week. Try a nearby area.")}</Text>
        </View>
      ) : null}
      {limit && near.length > limit ? (
        <Pressable onPress={() => router.push("/shops")} style={styles.more}>
          <Text style={styles.moreText}>{t("See all {n} shops", { n: near.length + (kv ? 1 : 0) })} ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Home: choose the location first, then "By shop" or "Kadai Veedhi - all products". */
export function StartShopping() {
  const loc = useMyLocation();
  if (loc === undefined) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 20 }} />;
  if (!loc) return <LocationForm />;
  return <ShopModeChoice title />;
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
  more: { alignSelf: "center", padding: 8 },
  moreText: { color: COLORS.terracotta, fontWeight: "800" },
});
