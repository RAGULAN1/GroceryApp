import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { disablePush, enablePush, pushOffer, pushOnFor, pushSupported } from "../../lib/push";
import { FChip, FRow } from "./AdminFilters";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const LINKS = [
  ["/offers", "🎁 Offers page"],
  ["/products", "🛒 All products"],
  ["/", "🏠 Home"],
];

/** Owner: get every new order on this phone + send an offer notification to all customers. */
export default function NotifyPanel() {
  const [adminOn, setAdminOn] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("/offers");
  const [sending, setSending] = useState("");
  useEffect(() => setAdminOn(pushOnFor("admin")), []);
  if (!pushSupported()) return null;

  const toggleAdmin = async () => {
    try {
      if (adminOn) {
        await disablePush("admin");
        setAdminOn(false);
      } else {
        await enablePush("admin");
        setAdminOn(true);
      }
    } catch (e) {
      showAlert("Notifications", e.message);
    }
  };

  const send = () => {
    if (!title.trim()) return showAlert("Title needed", "Type a short title, e.g. 🎉 Diwali combo - 20% off");
    showAlert("Send to all customers?", `"${title.trim()}" goes to every customer who turned on notifications.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send",
        onPress: async () => {
          setSending("Sending…");
          try {
            const r = await pushOffer({ title: title.trim(), body: body.trim(), url: link }, (sent) => setSending(`Sending… ${sent}`));
            setSending("");
            showAlert("Sent", r.tried ? `Delivered to ${r.sent} of ${r.tried} phones.` : "No customer has turned on notifications yet.");
            setTitle("");
            setBody("");
          } catch (e) {
            setSending("");
            showAlert("Could not send", e.message);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.card} nativeID="notify-panel">
      <Text style={styles.title}>🔔 Notifications &amp; offers</Text>
      <View style={styles.row}>
        <Text style={[styles.text, { flex: 1, minWidth: 200 }]}>
          {adminOn ? "This phone gets a notification for every new order (even when the app is closed)." : "Get a notification on this phone for every new order."}
        </Text>
        <Pressable nativeID="admin-push" onPress={toggleAdmin} style={[styles.btn, !adminOn && styles.solid]}>
          <Text style={[styles.btnText, !adminOn && { color: "#fff" }]}>{adminOn ? "🔕 Turn off" : "🔔 Turn on"}</Text>
        </Pressable>
      </View>

      <Text style={[styles.title, { fontSize: 15, marginTop: 8 }]}>📣 Send an offer to customers</Text>
      <TextInput nativeID="offer-title" value={title} onChangeText={setTitle} placeholder="Title, e.g. 🎉 Pongal combo - save ₹120" placeholderTextColor="#999" style={styles.input} maxLength={80} />
      <TextInput value={body} onChangeText={setBody} placeholder="Message (optional), e.g. Rice + dal + oil pack. Today only." placeholderTextColor="#999" style={styles.input} maxLength={200} />
      <FRow label="Opens:">
        {LINKS.map(([k, l]) => (
          <FChip key={k} label={l} active={link === k} onPress={() => setLink(k)} />
        ))}
      </FRow>
      <View style={styles.row}>
        <Pressable nativeID="offer-send" onPress={send} disabled={!!sending} style={[styles.btn, styles.solid, sending && { opacity: 0.6 }]}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>📣 Send offer</Text>}
        </Pressable>
        {sending ? <Text style={styles.text}>{sending}</Text> : null}
      </View>
      <Text style={styles.small}>Only customers who tapped &quot;Turn on notifications&quot; get it. Please send offers sparingly (1-2 a week).</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 8, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "800", color: GREEN },
  text: { color: "#333", lineHeight: 19 },
  small: { color: "#777", fontSize: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: "#222" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9, minWidth: 110, alignItems: "center" },
  solid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnText: { color: GREEN, fontWeight: "700" },
});
