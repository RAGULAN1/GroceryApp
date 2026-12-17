import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { upiLink, upiQr, validUpiId } from "../../lib/upi";

/**
 * "Pay ₹X with UPI" button + QR code for an order. Money goes straight to the shop's UPI ID.
 * The shop marks the order paid after it sees the payment (no gateway, free).
 */
export default function UpiPayBox({ upiId, payee, amount, orderNo, paid, style }) {
  const { t } = useLang();
  const [qr, setQr] = useState("");
  const ok = validUpiId(upiId) && Number(amount) > 0;
  const link = ok ? upiLink({ upiId, name: payee, amount, note: `Order ${orderNo}` }) : "";
  useEffect(() => {
    if (!link) return;
    upiQr(link)
      .then(setQr)
      .catch(() => setQr(""));
  }, [link]);
  if (!ok) return null;
  if (paid)
    return (
      <View style={[styles.box, styles.paid, style]} nativeID="upi-paid">
        <Text style={styles.paidText}>✅ {t("Paid by UPI - thank you!")}</Text>
      </View>
    );
  const mobile = Platform.OS !== "web" || /Android|iPhone|iPad/i.test(typeof navigator !== "undefined" ? navigator.userAgent : "");
  return (
    <View style={[styles.box, style]} nativeID="upi-box">
      <Text style={styles.title}>📱 {t("Pay {amount} by UPI", { amount: formatPrice(amount) })}</Text>
      {mobile ? (
        <Pressable nativeID="upi-pay" onPress={() => Linking.openURL(link)} style={styles.btn}>
          <Text style={styles.btnText}>{t("Pay with GPay / PhonePe / Paytm")}</Text>
        </Pressable>
      ) : null}
      {qr ? (
        <View style={{ alignItems: "center", gap: 4 }}>
          <Image source={{ uri: qr }} style={{ width: 200, height: 200 }} contentFit="contain" accessibilityLabel="UPI QR code" />
          <Text style={styles.small}>{t("Or scan this QR code with any UPI app")}</Text>
        </View>
      ) : null}
      <Text style={styles.small}>
        {t("Paying to")}: {payee} · {upiId}
      </Text>
      <Text style={styles.small}>{t("After you pay, the shop checks the payment and marks your order as paid.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#F2F6FF", borderRadius: 14, borderWidth: 1, borderColor: "#C9D6F5", padding: 14, gap: 8, width: "100%" },
  paid: { backgroundColor: "#E8F5E9", borderColor: "#A5D6A7" },
  paidText: { color: "#1B5E20", fontWeight: "800", textAlign: "center" },
  title: { fontWeight: "800", fontSize: 16, color: COLORS.text },
  btn: { backgroundColor: "#5F259F", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
  small: { color: COLORS.muted, fontSize: 12, textAlign: "center" },
});
