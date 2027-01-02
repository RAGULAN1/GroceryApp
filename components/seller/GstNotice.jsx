import { Pressable, StyleSheet, Text } from "react-native";
import { gstToConfirm } from "../../lib/gstMode";
import { useLang } from "../../lib/i18n";
import { shopCan } from "../../lib/roles";

/** Dashboard: a shop that had a GSTIN before the GST button confirms it once, in Shop settings. Only for the shop admin. */
export default function GstNotice({ shop, onOpen }) {
  const { t } = useLang();
  if (!gstToConfirm(shop) || shop.team || !shopCan(shop, "settings:edit")) return null;
  return (
    <Pressable nativeID="gst-notice" onPress={onOpen} style={styles.box}>
      <Text style={styles.title}>🧾 {t("Please confirm your GST")}</Text>
      <Text style={styles.text}>{t("Your bills show GST with the GSTIN {no}. Please check it once.", { no: shop.gstin })}</Text>
      <Text style={styles.link}>{t("Open")} ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#FFF8E1", borderColor: "#FFE08A", borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  title: { fontWeight: "800", color: "#1A2E1A", fontSize: 15 },
  text: { color: "#6B5B1E", fontWeight: "600", lineHeight: 20 },
  link: { color: "#C4622D", fontWeight: "800" },
});
