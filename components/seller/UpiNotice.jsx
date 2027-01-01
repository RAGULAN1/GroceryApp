import { Pressable, StyleSheet, Text } from "react-native";
import { takesOnlineOrders } from "../../lib/checkoutPay";
import { useLang } from "../../lib/i18n";
import { shopUpiId } from "../../lib/upi";

const ADD_UPI = "Add your UPI ID to accept UPI and Tick & Pick";
const ADD_UPI_ONLY = "Add your UPI ID to accept UPI"; // Tick & Pick already works: full payment at the shop is on

/** Shop screen (Dashboard and Shop settings): shown until the shop has its own correct UPI ID. onOpen: go to Shop settings. */
export default function UpiNotice({ shop, onOpen }) {
  const { t } = useLang();
  if (shopUpiId(shop)) return null;
  return (
    <Pressable nativeID="upi-notice" onPress={onOpen} disabled={!onOpen} style={styles.box}>
      <Text style={styles.title}>📱 {t(shop.pickupCash === true ? ADD_UPI_ONLY : ADD_UPI)}</Text>
      {shop.upiId ? <Text style={styles.text}>{t("The UPI ID \"{id}\" is not correct. Please type it again.", { id: shop.upiId })}</Text> : null}
      {takesOnlineOrders(shop) ? null : <Text style={styles.text}>{t("Until then your shop gets no online orders.")}</Text>}
      {onOpen ? <Text style={styles.link}>{t("Open")} ›</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#FFF8E1", borderColor: "#FFE08A", borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  title: { fontWeight: "800", color: "#1A2E1A", fontSize: 15 },
  text: { color: "#6B5B1E", fontWeight: "600", lineHeight: 20 },
  link: { color: "#C4622D", fontWeight: "800" },
});
