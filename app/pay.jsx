import { useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import UpiPayBox from "../components/store/UpiPayBox";
import { COLORS } from "../constants/store";
import { useHydrated } from "../hooks/use-store-layout";
import { useLang } from "../lib/i18n";
import { useStoreSettings } from "../lib/storeSettings";

/** /pay?am=500&note=... - opened from WhatsApp reminders (WhatsApp can't open upi:// links directly). */
export default function PayScreen() {
  const params = useLocalSearchParams();
  const hydrated = useHydrated();
  const { t } = useLang();
  const s = useStoreSettings();
  const amount = hydrated ? Number(params.am) || 0 : 0;
  const note = hydrated ? String(params.note || "Kadai Veedhi") : "";
  return (
    <StorePage>
      <Seo title="Pay by UPI" path="/pay" noindex />
      <View style={styles.wrap}>
        <Text style={styles.title}>💳 {t("Pay by UPI")}</Text>
        {amount > 0 && s.upiId ? (
          <UpiPayBox upiId={s.upiId} payee={s.shopName || "Kadai Veedhi"} amount={amount} orderNo={note} />
        ) : (
          <Text style={styles.muted}>{hydrated ? t("This payment link is not complete. Please contact the shop.") : ""}</Text>
        )}
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 16, gap: 12, maxWidth: 520, width: "100%", alignSelf: "center" },
  title: { fontSize: 22, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted },
});
