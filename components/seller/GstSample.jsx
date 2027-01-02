import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { billHtml } from "../../lib/billPrint";
import { sampleBill } from "../../lib/gstSample";
import { useLang } from "../../lib/i18n";
import { fetchListings } from "../../lib/shops";

/** How a GST bill of this shop will look, with a few of its own products. Nothing is saved. */
export default function GstSample({ shop, gstin }) {
  const { t } = useLang();
  const [list, setList] = useState(null);
  useEffect(() => {
    let live = true;
    fetchListings(shop.id, { signedIn: true }).then((l) => live && setList(l), () => live && setList([]));
    return () => {
      live = false;
    };
  }, [shop.id]);
  if (Platform.OS !== "web") return null;
  if (!list) return <ActivityIndicator color={COLORS.green} />;
  const { bill, example, noRate } = sampleBill(shop, gstin, list);
  return (
    <View nativeID="gst-sample" style={{ gap: 6 }}>
      <Text style={styles.text}>{t("This is only a sample. It is not saved.")}</Text>
      {example ? <Text style={styles.text}>{t("None of your products has a GST rate yet, so an example item is shown.")}</Text> : null}
      {noRate ? <Text style={styles.warn}>⚠️ {t("{name} has no GST rate, so the bill shows no GST for it.", { name: noRate })}</Text> : null}
      <iframe title={t("Sample bill")} srcDoc={billHtml(bill, "80")} sandbox="" style={{ width: "100%", maxWidth: 340, height: 430, border: "1px solid #ddd", borderRadius: 8, background: "#fff" }} />
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: "#666", fontSize: 13, lineHeight: 19 },
  warn: { color: "#856404", fontWeight: "700", fontSize: 13, lineHeight: 19 },
});
