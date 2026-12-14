import { useLocalSearchParams, useRouter } from "expo-router";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useLang } from "../lib/i18n";
import { paymentMethodsOf, useStoreSettings } from "../lib/storeSettings";
import { formatPrice } from "../lib/price";

/** Shown after an order is placed: /order-confirmed?id=...&total=...&slot=...&payment=... */
export default function OrderConfirmedScreen() {
  const router = useRouter();
  const { id = "", total, slot, payment, items, name } = useLocalSearchParams();
  const orderNo = String(id).slice(-6).toUpperCase();
  const settings = useStoreSettings();
  const { t } = useLang();
  const shopWhatsapp = String(settings.whatsapp || "").replace(/\D/g, "");
  const paymentLabel = paymentMethodsOf({ cashOnDelivery: true, upiOnDelivery: true }).find((m) => m.id === payment)?.label || payment;

  const whatsappText = encodeURIComponent(
    `Hi ${settings.shopName}, I just placed order #${orderNo}${total ? ` (${formatPrice(total)})` : ""}${slot ? ` for the ${slot} slot` : ""}.`,
  );

  return (
    <StorePage>
      <Seo title="Order placed" path="/order-confirmed" noindex />
      <View style={styles.wrap}>
        <View style={styles.tick}>
          <Text style={styles.tickText}>✓</Text>
        </View>
        <Text style={styles.title}>{t("Order placed!")}</Text>
        <Text style={styles.sub}>
          {t("Thank you{name}. We've received your order and will deliver it in your chosen slot.", { name: name ? `, ${name}` : "" })}
        </Text>

        <View style={styles.card}>
          {orderNo ? <Row label={t("Order number")} value={`#${orderNo}`} bold /> : null}
          {items ? <Row label={t("Items")} value={String(items)} /> : null}
          {total ? <Row label={t("Total to pay")} value={formatPrice(total)} bold /> : null}
          {slot ? <Row label={t("Delivery slot")} value={String(slot)} /> : null}
          {paymentLabel ? <Row label={t("Payment")} value={t(String(paymentLabel))} /> : null}
        </View>

        <Text style={styles.note}>{t("You can follow your order status anytime under My Orders.")}</Text>

        <View style={styles.buttons}>
          <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => router.replace("/login")}>
            <Text style={styles.btnPrimaryText}>{t("View my orders")}</Text>
          </Pressable>
          <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => router.replace("/")}>
            <Text style={styles.btnOutlineText}>{t("Continue shopping")}</Text>
          </Pressable>
          {shopWhatsapp ? (
            <Pressable
              style={[styles.btn, styles.btnWhatsapp]}
              onPress={() => Linking.openURL(`https://wa.me/${shopWhatsapp}?text=${whatsappText}`)}
            >
              <Text style={styles.btnPrimaryText}>{t("Message us on WhatsApp")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </StorePage>
  );
}

function Row({ label, value, bold }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, bold && { fontWeight: "800", fontSize: 16 }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", paddingVertical: 32, maxWidth: 520, width: "100%", alignSelf: "center" },
  tick: { width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  tickText: { color: "#fff", fontSize: 38, fontWeight: "800" },
  title: { fontSize: 28, fontWeight: "800", color: COLORS.text, marginTop: 16 },
  sub: { fontSize: 15, color: COLORS.muted, textAlign: "center", marginTop: 6, lineHeight: 22 },
  card: {
    width: "100%",
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    marginTop: 24,
    gap: 10,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  rowLabel: { fontSize: 14, color: COLORS.muted },
  rowValue: { fontSize: 14, color: COLORS.text, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  note: { fontSize: 13, color: COLORS.muted, marginTop: 14, textAlign: "center" },
  buttons: { width: "100%", gap: 10, marginTop: 20 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnPrimary: { backgroundColor: COLORS.terracotta },
  btnPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  btnOutline: { borderWidth: 1.5, borderColor: COLORS.green },
  btnOutlineText: { color: COLORS.green, fontWeight: "800", fontSize: 15 },
  btnWhatsapp: { backgroundColor: "#1F8F4E" },
});
