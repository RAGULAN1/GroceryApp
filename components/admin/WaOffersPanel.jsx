import { useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { whatsappLink } from "../../lib/orderText";

const GREEN = "#1A2E1A";

/**
 * Admin -> 🎁 Combos -> 📣 WhatsApp offer (PLAN.md): send an offer to all customers (on by default),
 * except those who unticked "Send me offers on WhatsApp". Free: one tap per customer opens WhatsApp with the message typed.
 */
export default function WaOffersPanel({ customers = [] }) {
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState({});
  const [copied, setCopied] = useState(false);
  const agreed = customers
    .map((c) => c.fields || {})
    .filter((f) => f.waOffers?.booleanValue !== false && String(f.phone?.stringValue || "").replace(/\D/g, "").length >= 10)
    .map((f) => ({ uid: f.uid?.stringValue, name: f.displayName?.stringValue || "", phone: String(f.phone.stringValue).replace(/\D/g, "").slice(-10) }));
  const copy = async () => {
    if (Platform.OS === "web" && navigator.clipboard) await navigator.clipboard.writeText(agreed.map((a) => `+91${a.phone}`).join("\n")).catch(() => {});
    setCopied(true);
  };
  const sendTo = (a) => {
    Linking.openURL(whatsappLink(`${msg.trim()}\n\n- ${"Kadai Veedhi"}\n(Reply STOP to stop offers)`, a.phone));
    setSent((s) => ({ ...s, [a.uid]: true }));
  };
  const next = agreed.find((a) => !sent[a.uid]);
  const doneCount = agreed.filter((a) => sent[a.uid]).length;
  return (
    <View style={styles.card} nativeID="wa-offers">
      <Text style={styles.title}>📣 WhatsApp offer</Text>
      <Text style={styles.small}>All customers with a phone number are listed ({agreed.length}), except those who turned offers off. Type the offer, then tap &quot;Send to next&quot; again and again (or Send for each).</Text>
      <TextInput nativeID="wa-offer-text" value={msg} onChangeText={setMsg} multiline placeholder={"e.g. 🪔 Deepavali kit ₹999 - only this week! / தீபாவளி கிட் ₹999 - இந்த வாரம் மட்டும்!"} placeholderTextColor="#999" style={styles.input} />
      {agreed.length ? (
        <Pressable
          nativeID="wa-send-next"
          disabled={!msg.trim() || !next}
          onPress={() => next && sendTo(next)}
          style={[styles.send, { alignSelf: "flex-start", paddingVertical: 10 }, (!msg.trim() || !next) && { opacity: 0.4 }]}
        >
          <Text style={styles.sendText}>{next ? `💬 Send to next (${doneCount + 1} of ${agreed.length}) · ${next.name || next.phone}` : `✓ Sent to all ${agreed.length}`}</Text>
        </Pressable>
      ) : null}
      {agreed.length ? (
        <Pressable onPress={copy} style={styles.btn}>
          <Text style={styles.btnText}>{copied ? "✓ Copied" : "📋 Copy numbers (for a WhatsApp Business broadcast list)"}</Text>
        </Pressable>
      ) : null}
      {agreed.map((a) => (
        <View key={a.uid} style={styles.row}>
          <Text style={{ flex: 1 }}>
            {a.name} · {a.phone}
          </Text>
          <Pressable
            nativeID={`wa-send-${a.uid}`}
            disabled={!msg.trim()}
            onPress={() => sendTo(a)}
            style={[styles.send, sent[a.uid] && styles.sent, !msg.trim() && { opacity: 0.4 }]}
          >
            <Text style={styles.sendText}>{sent[a.uid] ? "✓ Sent" : "💬 Send"}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 8, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "800", color: GREEN },
  small: { color: "#666", fontSize: 12 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, padding: 10, minHeight: 70, textAlignVertical: "top", color: "#222" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#f3f3f3", paddingTop: 6 },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, alignSelf: "flex-start" },
  btnText: { color: GREEN, fontWeight: "700" },
  send: { backgroundColor: "#1FA855", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  sent: { backgroundColor: "#9E9E9E" },
  sendText: { color: "#fff", fontWeight: "800" },
});
