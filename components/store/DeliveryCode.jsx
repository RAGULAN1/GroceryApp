import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { codeOf, myPickupCode } from "../../lib/deliveryProof";
import { useLang } from "../../lib/i18n";
import { myUid } from "../../lib/shops";

/** My orders: "🔐 Delivery code 4821 - tell it to the delivery person" (proof of delivery); pickup: show it at the shop. */
export default function DeliveryCode({ orderId, pickup = false }) {
  const { t } = useLang();
  const [code, setCode] = useState("");
  useEffect(() => {
    myUid()
      .then((uid) => (uid ? (pickup ? myPickupCode : codeOf)(uid, orderId) : ""))
      .then(setCode)
      .catch(() => {});
  }, [orderId, pickup]);
  if (!code) return null;
  return (
    <View style={styles.box} nativeID={`code-${orderId}`}>
      <Text style={styles.label}>🔐 {t(pickup ? "Pickup code" : "Delivery code")}</Text>
      <Text style={styles.code}>{code}</Text>
      <Text style={styles.small}>{t(pickup ? "Show this code at the shop when you collect your order. Do not share it before that." : "Tell this code to the delivery person when you get your order.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#EEF4FF", borderRadius: 12, padding: 10, marginTop: 8, alignItems: "center" },
  label: { color: COLORS.muted, fontWeight: "700", fontSize: 12 },
  code: { fontSize: 28, fontWeight: "800", letterSpacing: 6, color: "#1A3E8A" },
  small: { color: COLORS.muted, fontSize: 12, textAlign: "center" },
});
