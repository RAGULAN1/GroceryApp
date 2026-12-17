import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { useMyPoints } from "../../lib/loyalty";
import { formatPrice } from "../../lib/price";
import { useStoreSettings } from "../../lib/storeSettings";

/** My account -> ⭐ My points (earned on every order, used as a discount at checkout). */
export default function MyPoints() {
  const { t } = useLang();
  const s = useStoreSettings();
  const points = useMyPoints();
  if (s.loyaltyOn === false) return null;
  return (
    <View style={styles.card} nativeID="my-points">
      <Text style={styles.title}>⭐ {t("My points")}</Text>
      <Text style={styles.big}>
        {points} <Text style={styles.worth}>= {formatPrice(points * (Number(s.pointValue) || 1))}</Text>
      </Text>
      <Text style={styles.small}>{t("Earn {n} point for every ₹100. Use them at checkout (up to {pct}% of an order).", { n: Number(s.pointsPer100) || 1, pct: Number(s.maxPointsPercent) || 20 })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFBEF", borderRadius: 16, borderWidth: 1, borderColor: "#F0D78C", padding: 16, gap: 4, marginBottom: 14 },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  big: { fontSize: 26, fontWeight: "800", color: "#8A5A00" },
  worth: { fontSize: 15, color: COLORS.muted, fontWeight: "600" },
  small: { color: COLORS.muted, fontSize: 12 },
});
