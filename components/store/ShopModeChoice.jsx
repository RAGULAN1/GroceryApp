import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useLang } from "../../lib/i18n";

const LOGO = require("../../assets/images/logo-mark.png");

/**
 * After choosing a location: shop from one shop, or search products from every shop.
 *   By shop     -> /shops (list) -> one shop's products. That shop's delivery boy or Kadai Veedhi delivers.
 *   Kadai Veedhi -> /products: our products + all nearby shops' products. Kadai Veedhi delivers.
 */
export default function ShopModeChoice({ onPick, title }) {
  const router = useRouter();
  const { t } = useLang();
  const { isTablet } = useStoreLayout();
  const go = (path) => {
    onPick?.();
    router.push(path);
  };
  return (
    <View style={{ gap: 8 }}>
      {title ? <Text style={styles.title}>{t("How do you want to shop?")}</Text> : null}
      <View style={[styles.row, isTablet && { flexDirection: "row" }]}>
        <Pressable nativeID="mode-shop" onPress={() => go("/shops")} style={({ hovered }) => [styles.card, isTablet && { flex: 1 }, hovered && styles.hover]}>
          <Text style={styles.emoji}>🏪</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.head}>{t("By shop")}</Text>
            <Text style={styles.text}>{t("Pick one shop near you and buy from it.")}</Text>
            <Text style={styles.small}>🛵 {t("Delivered by the shop's delivery boy or Kadai Veedhi")}</Text>
          </View>
        </Pressable>
        <Pressable nativeID="mode-products" onPress={() => go("/products")} style={({ hovered }) => [styles.card, isTablet && { flex: 1 }, hovered && styles.hover]}>
          <Image source={LOGO} style={{ width: 40, height: 40 }} contentFit="contain" />
          <View style={{ flex: 1 }}>
            <Text style={styles.head}>{t("Kadai Veedhi - all products")}</Text>
            <Text style={styles.text}>{t("Our products and products from all shops near you, in one place.")}</Text>
            <Text style={styles.small}>🚚 {t("Kadai Veedhi collects and delivers")}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  row: { gap: 10 },
  card: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    backgroundColor: COLORS.white,
    borderWidth: 1.5,
    borderColor: COLORS.green,
    borderRadius: 14,
    padding: 14,
  },
  hover: { borderColor: COLORS.terracotta },
  emoji: { fontSize: 32 },
  head: { fontSize: 16, fontWeight: "800", color: COLORS.green },
  text: { color: COLORS.text, marginTop: 2, lineHeight: 19 },
  small: { color: COLORS.muted, marginTop: 4, fontSize: 12 },
});
