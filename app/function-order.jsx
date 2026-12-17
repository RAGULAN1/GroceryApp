import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { useLoggedIn } from "../components/store/LoginGate";
import { COLORS } from "../constants/store";
import { showAlert } from "../lib/alert";
import { cleanDate, daysLeft } from "../lib/expiry";
import { EVENTS, sendFunctionOrder } from "../lib/functionOrders";
import { useLang } from "../lib/i18n";

/** /function-order - bulk order for a wedding / temple function / party. The shop sends a price; the customer pays an advance by UPI. */
export default function FunctionOrderScreen() {
  const router = useRouter();
  const { t, lang } = useLang();
  const loggedIn = useLoggedIn();
  const [event, setEvent] = useState("wedding");
  const [date, setDate] = useState("");
  const [people, setPeople] = useState("");
  const [items, setItems] = useState("");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem("kadai_user").then((raw) => {
      try {
        const u = JSON.parse(raw || "{}");
        setName((n) => n || (u.displayName && !u.displayName.includes("@") ? u.displayName : ""));
        setPhone((p) => p || String(u.phone || "").replace(/^\+91/, ""));
      } catch {}
    });
  }, []);

  const send = async () => {
    const d = cleanDate(date);
    if (!d || daysLeft(d) < 1) return showAlert(t("Function date"), t("Type the function date like 31-12-2026 (from tomorrow)."));
    if (!items.trim()) return showAlert(t("Items"), t("Type the items and how much you need."));
    if (!name.trim() || !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, "").slice(-10))) return showAlert(t("Please fill these"), t("Your name and 10-digit mobile number."));
    setBusy(true);
    try {
      await sendFunctionOrder({ name, phone, event, eventDate: d, people, items, address });
      setSent(true);
    } catch (e) {
      showAlert(t("Could not send"), e.message);
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (loggedIn === false)
    body = (
      <View style={styles.card}>
        <Text style={styles.text}>{t("Please log in to ask for a function order.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.push({ pathname: "/login-screen", params: { returnTo: "/function-order" } })}>
          <Text style={styles.btnText}>{t("Log in / Sign up")}</Text>
        </Pressable>
      </View>
    );
  else if (sent)
    body = (
      <View style={[styles.card, { alignItems: "center" }]} nativeID="function-sent">
        <Text style={{ fontSize: 44 }}>✅</Text>
        <Text style={styles.h2}>{t("Request sent!")}</Text>
        <Text style={styles.text}>{t("We will send you the price and the advance amount. You will see it in My orders - pay the advance by UPI to confirm the order.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.push("/login")}>
          <Text style={styles.btnText}>{t("Go to My orders")}</Text>
        </Pressable>
      </View>
    );
  else
    body = (
      <View style={styles.card}>
        <Text style={styles.label}>1. {t("Which function?")}</Text>
        <View style={styles.row}>
          {EVENTS.map(([k, en, ta]) => (
            <Pressable key={k} nativeID={`fn-event-${k}`} onPress={() => setEvent(k)} style={[styles.chip, event === k && styles.chipOn]}>
              <Text style={[styles.chipText, event === k && { color: "#fff" }]}>{lang === "ta" ? ta : en}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
            <Text style={styles.label}>2. {t("Function date")}</Text>
            <TextInput nativeID="fn-date" value={date} onChangeText={setDate} placeholder="31-12-2026" placeholderTextColor="#9AA096" style={styles.input} />
          </View>
          <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
            <Text style={styles.label}>3. {t("How many people?")}</Text>
            <TextInput nativeID="fn-people" value={people} onChangeText={(x) => setPeople(x.replace(/\D/g, "").slice(0, 5))} keyboardType="number-pad" placeholder="200" placeholderTextColor="#9AA096" style={styles.input} />
          </View>
        </View>
        <Text style={styles.label}>4. {t("Items and how much")}</Text>
        <TextInput
          nativeID="fn-items"
          value={items}
          onChangeText={setItems}
          multiline
          placeholder={t("e.g. Ponni rice 50 kg, toor dal 10 kg, oil 15 L, sugar 10 kg")}
          placeholderTextColor="#9AA096"
          style={[styles.input, { minHeight: 110, textAlignVertical: "top" }]}
        />
        <Text style={styles.label}>5. {t("Delivery address (function hall / home)")}</Text>
        <TextInput nativeID="fn-address" value={address} onChangeText={setAddress} multiline placeholderTextColor="#9AA096" style={[styles.input, { minHeight: 60, textAlignVertical: "top" }]} />
        <View style={styles.row}>
          <TextInput value={name} onChangeText={setName} placeholder={t("Your name")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 140 }]} />
          <TextInput nativeID="fn-phone" value={phone} onChangeText={(x) => setPhone(x.replace(/\D/g, ""))} placeholder={t("Mobile number")} keyboardType="phone-pad" maxLength={10} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 140 }]} />
        </View>
        <Pressable nativeID="fn-send" onPress={send} disabled={busy} style={[styles.btn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>📤 {t("Ask for price")}</Text>}
        </Pressable>
      </View>
    );

  return (
    <StorePage>
      <Seo title="Function orders" path="/function-order" description="Bulk groceries for weddings, temple functions and parties - get a price, pay a small advance by UPI." />
      <View style={styles.wrap}>
        <Text style={styles.title}>🎉 {t("Function / bulk order")}</Text>
        <Text style={styles.sub}>{t("Weddings, temple functions, parties - tell us what you need. We send the price; pay a small advance by UPI to confirm.")}</Text>
        {body}
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 12, gap: 12, maxWidth: 620, width: "100%", alignSelf: "center" },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.text },
  sub: { color: COLORS.muted, lineHeight: 20 },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16, gap: 10 },
  h2: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  text: { color: COLORS.text, lineHeight: 21, textAlign: "center" },
  label: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: COLORS.text, backgroundColor: "#FFFDF8" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#fff" },
  chipOn: { backgroundColor: COLORS.green },
  chipText: { color: COLORS.green, fontWeight: "700" },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 4 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});
