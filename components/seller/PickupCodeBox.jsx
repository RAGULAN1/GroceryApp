import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";

/**
 * Tick & Pick hand-over: the shop types the 4-digit code from the customer's phone. firestore.rules compares it -
 * the shop never sees the real one. The shop owner (not the team) can finish without it by writing a reason.
 */
export default function PickupCodeBox({ order, owner, busy, onFinish }) {
  const { t } = useLang();
  const [code, setCode] = useState("");
  const [noCode, setNoCode] = useState(false);
  const [reason, setReason] = useState("");
  const codeOk = /^\d{4}$/.test(code);
  const reasonOk = reason.trim().length >= 3;
  const button = (id, ok, label, changes) => (
    <Pressable nativeID={`${id}-${order.id}`} disabled={!ok || busy} onPress={() => onFinish(changes)} style={[styles.btn, (!ok || busy) && { opacity: 0.45 }]}>
      <Text style={styles.btnText}>{t(label)}</Text>
    </Pressable>
  );
  return (
    <View style={styles.box} nativeID={`pickup-code-${order.id}`}>
      <Text style={styles.title}>🔐 {t("Ask the customer for the pickup code")}</Text>
      <Text style={styles.small}>{t("It is on their phone, under My orders.")}</Text>
      <View style={styles.row}>
        <TextInput
          nativeID={`code-in-${order.id}`}
          value={code}
          onChangeText={(x) => setCode(x.replace(/\D/g, "").slice(0, 4))}
          keyboardType="number-pad"
          maxLength={4}
          placeholder="0000"
          placeholderTextColor="#B9BDB4"
          accessibilityLabel={t("Pickup code")}
          style={[styles.input, styles.code]}
        />
        {button("code-ok", codeOk, "✅ Collected by customer", { deliveryCode: code })}
      </View>
      {!owner ? (
        <Text style={styles.small}>{t("No code? Only the shop owner can finish the order without it.")}</Text>
      ) : !noCode ? (
        <Pressable nativeID={`no-code-${order.id}`} onPress={() => setNoCode(true)} style={styles.link}>
          <Text style={styles.linkText}>{t("The customer has no code")}</Text>
        </Pressable>
      ) : (
        <>
          <Text style={styles.small}>{t("Write the reason. It is kept on the order.")}</Text>
          <View style={styles.row}>
            <TextInput nativeID={`reason-${order.id}`} value={reason} onChangeText={setReason} maxLength={200} placeholder={t("Example: phone battery is dead, I know the customer")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 200 }]} />
            {button("reason-ok", reasonOk, "✅ Finish without the code", { noCodeReason: reason.trim() })}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#EEF4FF", borderRadius: 12, padding: 12, marginTop: 8, gap: 8 },
  title: { color: "#1A3E8A", fontWeight: "800", fontSize: 15 },
  small: { color: COLORS.muted, fontSize: 13 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, backgroundColor: "#FFFDF8", color: COLORS.text },
  code: { width: 120, fontSize: 22, fontWeight: "800", letterSpacing: 6, textAlign: "center" },
  btn: { backgroundColor: COLORS.green, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14 },
  btnText: { color: "#fff", fontWeight: "800" },
  link: { alignSelf: "flex-start", paddingVertical: 4 },
  linkText: { color: "#1A3E8A", fontWeight: "700", textDecorationLine: "underline" },
});
