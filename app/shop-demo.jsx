import { Pressable, StyleSheet, Text, View } from "react-native";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useHydrated } from "../hooks/use-store-layout";
import { useLang } from "../lib/i18n";
import { exitDemo, isDemo, startDemo } from "../lib/demo";

const POINTS = [
  "🧾 Counter billing with barcode, GST bill, WhatsApp bill",
  "📦 Stock, low-stock order to supplier, labels",
  "📒 Credit book, supplier dues, day closing",
  "💸 Expenses & profit, reports, staff attendance",
  "📲 Online orders and QR poster",
];

/** /shop-demo - try the shop screen on sample data (lib/demo.js). Nothing reaches the real database. */
export default function ShopDemoScreen() {
  const { t } = useLang();
  const hydrated = useHydrated();
  const on = hydrated && isDemo();
  return (
    <StorePage>
      <Seo title="Try the shop app - demo" path="/shop-demo" description="Try Kadai Veedhi's shop app with a sample shop: counter billing, stock, credit book, reports. Nothing is saved." />
      <View style={styles.wrap} nativeID="demo-page">
        <Text style={styles.title}>🎓 {t("Try the shop app")}</Text>
        <Text style={styles.text}>{t("A sample shop with products, bills, credit book and suppliers. Try billing, stock and reports. Nothing is saved and nothing is sent to anyone's account.")}</Text>
        {POINTS.map((p) => (
          <Text key={p} style={styles.point}>{t(p)}</Text>
        ))}
        <Pressable nativeID="demo-start" onPress={startDemo} style={styles.btn}>
          <Text style={styles.btnText}>▶ {t(on ? "Start again with fresh sample data" : "Start the demo")}</Text>
        </Pressable>
        {on ? (
          <Pressable nativeID="demo-stop" onPress={exitDemo} style={[styles.btn, styles.btnLine]}>
            <Text style={[styles.btnText, { color: COLORS.green }]}>{t("Exit demo")}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.small}>{t("Your own login on this phone comes back when you tap Exit demo or close this tab.")}</Text>
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 16, gap: 10, maxWidth: 560, width: "100%", alignSelf: "center" },
  title: { fontSize: 24, fontWeight: "900", color: COLORS.text },
  text: { color: COLORS.text, fontSize: 15, lineHeight: 22 },
  point: { color: COLORS.text, fontSize: 15 },
  small: { color: COLORS.muted, fontSize: 13 },
  btn: { backgroundColor: COLORS.green, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 6 },
  btnLine: { backgroundColor: "#fff", borderWidth: 1.5, borderColor: COLORS.green },
  btnText: { color: "#fff", fontWeight: "900", fontSize: 16 },
});
