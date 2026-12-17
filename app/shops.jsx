import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import LocationBar from "../components/store/LocationPicker";
import { NearbyShops } from "../components/store/NearbyShops";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { useLang } from "../lib/i18n";

/** /shops - choose location, then the shops that deliver there. */
export default function ShopsScreen() {
  const router = useRouter();
  const { t } = useLang();
  const { isWide } = useStoreLayout();
  return (
    <StorePage>
      <Seo title="Shops near you" path="/shops" description="Grocery shops in Erode and Namakkal that deliver to your area - order online from Kadai Veedhi and local shops." />
      <View style={[styles.wrap, isWide && { maxWidth: 760 }]}>
        <Text style={styles.title}>{t("Shops near you")}</Text>
        <Text style={styles.sub}>{t("Choose your area to see the shops that deliver to you.")}</Text>
        <LocationBar />
        <NearbyShops />
        <Pressable onPress={() => router.push("/contact")} style={styles.sell}>
          <Text style={styles.sellText}>🏪 {t("Own a grocery shop? Contact us to sell on Kadai Veedhi")} ›</Text>
        </Pressable>
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 12, gap: 12, width: "100%", alignSelf: "center" },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.text },
  sub: { color: COLORS.muted, marginTop: -6 },
  sell: { alignSelf: "center", padding: 10 },
  sellText: { color: COLORS.green, fontWeight: "700" },
});
