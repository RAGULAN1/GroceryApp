import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { enablePush, pushOnFor, pushSupported } from "../../lib/push";

/** Customer: "🔔 Get order updates & offers" - notifications even when the app is closed. */
export default function PushOptIn({ style }) {
  const { t } = useLang();
  const [state, setState] = useState("hidden"); // hidden | off | on | busy
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!pushSupported()) return;
    setState(pushOnFor("customer") ? "on" : "off");
  }, []);
  if (state === "hidden") return null;
  const turnOn = async () => {
    setState("busy");
    try {
      await enablePush("customer");
      setState("on");
      setMsg("");
    } catch (e) {
      setState("off");
      setMsg(e.message);
    }
  };
  return (
    <View style={[styles.box, state === "on" && styles.on, style]} nativeID="push-optin">
      <Text style={styles.text}>
        {state === "on" ? `🔔 ${t("Notifications are on - we will tell you when your order is packed, on the way and delivered, and send you offers.")}` : `🔔 ${t("Get a notification when your order is packed, on the way and delivered - and our best offers.")}`}
      </Text>
      {state !== "on" ? (
        <Pressable nativeID="push-optin-btn" onPress={turnOn} disabled={state === "busy"} style={[styles.btn, state === "busy" && { opacity: 0.6 }]}>
          <Text style={styles.btnText}>{t("Turn on notifications")}</Text>
        </Pressable>
      ) : null}
      {msg ? <Text style={styles.err}>{msg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#FFF8E6", borderWidth: 1, borderColor: "#F0D78C", borderRadius: 12, padding: 12, gap: 8 },
  on: { backgroundColor: "#E8F1E4", borderColor: "#B7D3B0" },
  text: { color: COLORS.text, lineHeight: 20 },
  btn: { alignSelf: "flex-start", backgroundColor: COLORS.terracotta, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  btnText: { color: "#fff", fontWeight: "800" },
  err: { color: COLORS.danger, fontSize: 13 },
});
