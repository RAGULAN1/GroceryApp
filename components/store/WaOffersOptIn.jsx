import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { getWaOffers, setWaOffers } from "../../lib/waOffers";

/** "☐ Send me offers on WhatsApp" - the customer's own choice (off unless they tick it). */
export default function WaOffersOptIn({ style }) {
  const { t } = useLang();
  const [on, setOn] = useState(null);
  useEffect(() => {
    getWaOffers()
      .then(setOn)
      .catch(() => setOn(false));
  }, []);
  if (on === null) return null;
  const toggle = () => setWaOffers(!on).then(setOn).catch(() => {});
  return (
    <Pressable nativeID="wa-offers-optin" onPress={toggle} style={[styles.box, style]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <Text style={styles.text}>
        {on ? "☑" : "☐"} 📣 {t("Send me offers on WhatsApp")}
      </Text>
      <Text style={styles.small}>{t("Only offers from this shop. Untick any time.")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 10, backgroundColor: COLORS.white },
  text: { color: COLORS.text, fontWeight: "700" },
  small: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
});
