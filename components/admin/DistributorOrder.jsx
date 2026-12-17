import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLang } from "../../lib/i18n";
import { whatsappLink } from "../../lib/orderText";

const PHONE_KEY = "kv_distributor_phone";
const readPhone = (k) => {
  try {
    return localStorage.getItem(k) || "";
  } catch {
    return "";
  }
};

/** The WhatsApp message: shop name, then "1. Toor Dal (per kg) - 20". Tamil + English. */
export function purchaseText(shopName, rows) {
  const lines = rows.map((r, i) => `${i + 1}. ${r.name}${r.unit ? ` (${r.unit})` : ""} - ${r.qty}`);
  return [`🧾 Purchase order / வாங்கும் பட்டியல் - ${shopName}`, "", ...lines, "", "Please send these items. / இந்தப் பொருட்களை அனுப்பவும்.", "Thank you / நன்றி"].join("\n");
}

/**
 * Low-stock purchase list (PLAN.md): tick the items, change how many, type the distributor's number once,
 * then one tap opens WhatsApp with the list typed (free wa.me link). Used in Admin -> Dashboard and the seller page.
 * items: [{ id, name, unit, stock, qty }] - qty = suggested amount to buy.
 */
export default function DistributorOrder({ items, shopName, storageKey = PHONE_KEY }) {
  const { t } = useLang();
  const [phone, setPhone] = useState("");
  const [qty, setQty] = useState({});
  const [off, setOff] = useState({});
  useEffect(() => setPhone(readPhone(storageKey)), [storageKey]);
  if (!items.length) return null;
  const rows = items.filter((i) => !off[i.id]).map((i) => ({ ...i, qty: qty[i.id] ?? String(i.qty) })).filter((r) => Number(r.qty) > 0);
  const digits = phone.replace(/\D/g, "").slice(-10);
  const send = () => {
    try {
      localStorage.setItem(storageKey, phone);
    } catch {
      // ignore
    }
    Linking.openURL(whatsappLink(purchaseText(shopName, rows), digits.length === 10 ? digits : ""));
  };
  return (
    <View style={styles.box} nativeID="distributor-order">
      <Text style={styles.title}>📦 {t("Order from distributor")}</Text>
      {items.map((i) => (
        <View key={i.id} style={styles.row}>
          <Pressable onPress={() => setOff((o) => ({ ...o, [i.id]: !o[i.id] }))} style={{ flex: 1 }}>
            <Text style={[styles.name, off[i.id] && styles.offText]} numberOfLines={1}>
              {off[i.id] ? "☐" : "☑"} {i.name}
              {i.unit ? ` · ${i.unit}` : ""} <Text style={styles.small}>({t("{n} left", { n: i.stock })})</Text>
            </Text>
          </Pressable>
          <TextInput
            nativeID={`dist-qty-${i.id}`}
            value={qty[i.id] ?? String(i.qty)}
            onChangeText={(v) => setQty((q) => ({ ...q, [i.id]: v.replace(/[^\d.]/g, "") }))}
            keyboardType="numeric"
            style={styles.input}
          />
        </View>
      ))}
      <View style={styles.row}>
        <TextInput
          nativeID="dist-phone"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder={t("Distributor's WhatsApp number")}
          placeholderTextColor="#999"
          style={[styles.input, { flex: 1, textAlign: "left" }]}
        />
        <Pressable nativeID="dist-send" disabled={!rows.length} onPress={send} style={[styles.send, !rows.length && { opacity: 0.4 }]}>
          <Text style={styles.sendText}>💬 {t("Send on WhatsApp")} ({rows.length})</Text>
        </Pressable>
      </View>
      <Text style={styles.small}>{t("The number is kept on this phone for next time.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: "#cfe3cf", backgroundColor: "#F3FAF3", borderRadius: 10, padding: 10, gap: 6, marginTop: 6 },
  title: { fontWeight: "800", color: "#1A2E1A", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  name: { color: "#333", fontWeight: "600" },
  offText: { color: "#999", textDecorationLine: "line-through" },
  small: { color: "#777", fontSize: 12, fontWeight: "400" },
  input: { width: 64, borderWidth: 1, borderColor: "#ccc", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#fff", textAlign: "center", color: "#222" },
  send: { backgroundColor: "#1FA855", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  sendText: { color: "#fff", fontWeight: "800" },
});
