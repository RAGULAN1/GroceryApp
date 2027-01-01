import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { takesOnlineOrders } from "../../lib/checkoutPay";
import { whatsappLink } from "../../lib/orderText";
import { planState } from "../../lib/shops";

const GREEN = "#1A2E1A";

/** The WhatsApp text (English + Tamil) asking a shop for its own UPI ID. */
export const askUpiText = (shop) =>
  [
    `🏪 ${shop.shopName} - Kadai Veedhi`,
    shop.pickupCash === true ? "Add your UPI ID to accept UPI." : "Add your UPI ID to accept UPI and Tick & Pick.",
    ...(takesOnlineOrders(shop) ? [] : ["Until then your shop gets no online orders."]),
    "Open kadaiveedhistore.com/shop-login → Settings → Shop settings, type your UPI ID (like shopname@okaxis) and save. The money goes straight to you.",
    "",
    shop.pickupCash === true ? "UPI பணம் பெற உங்கள் UPI ID-ஐச் சேர்க்கவும்." : "UPI மற்றும் டிக் & பிக் ஆர்டர்களை ஏற்க உங்கள் UPI ID-ஐச் சேர்க்கவும்.",
    ...(takesOnlineOrders(shop) ? [] : ["அதுவரை உங்கள் கடைக்கு ஆன்லைன் ஆர்டர்கள் வராது."]),
    "kadaiveedhistore.com/shop-login → அமைப்புகள் → கடை அமைப்புகள் திறந்து, உங்கள் UPI ID-ஐ டைப் செய்து சேமிக்கவும். பணம் நேராக உங்களுக்கே வரும்.",
  ].join("\n");

/** Admin -> Shops -> 📱 No UPI ID: live shops that cannot take UPI, each with one-tap WhatsApp. */
export default function NoUpiShops({ shops }) {
  if (!shops.length) return null;
  return (
    <View nativeID="no-upi" style={styles.box}>
      <Text style={styles.title}>📱 Ask for the UPI ID ({shops.length})</Text>
      {shops.map((x) => (
        <View key={x.id} nativeID={`no-upi-${x.id}`} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{x.shopName}</Text>
            <Text style={styles.small}>
              📞 {x.mobile || "-"} · {planState(x).plan?.label || x.role || "No pack yet"}
              {x.upiId ? ` · wrong ID: ${x.upiId}` : ""}
            </Text>
            {takesOnlineOrders(x) ? null : <Text style={[styles.small, { color: "#B3261E", fontWeight: "700" }]}>Gets no online orders (Tick & Pick only)</Text>}
          </View>
          <Pressable nativeID={`no-upi-send-${x.id}`} onPress={() => Linking.openURL(whatsappLink(askUpiText(x), x.mobile))} style={styles.btn}>
            <Text style={styles.btnText}>💬 WhatsApp</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#E8D9A8", backgroundColor: "#FFF9E8", gap: 6 },
  title: { fontWeight: "800", color: GREEN, fontSize: 15 },
  small: { fontSize: 12, color: "#555" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#F0E6C8" },
  name: { fontWeight: "700", color: GREEN },
  btn: { backgroundColor: "#25D366", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
});
