import { Image } from "expo-image";
import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { COLORS, SITE_URL } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { useStoreSettings } from "../../lib/storeSettings";

const SEEN = "kv_welcome_seen";
const LOGO = require("../../assets/images/logo-full.png");

// PLAN.md Part 1 - the customer sales pitch. [Blanks] stay as placeholders until the owner fills them
// (contact details come from Admin -> Store when they are set).
const POINTS = [
  ["🤝", "A shop you know.", "The owner packs your order himself. Call us and we fix any problem the same day."],
  ["🗣️", "Fully in Tamil.", "Search for துவரம் பருப்பு or Toor Dal. Both work."],
  ["🌾", "Local products.", "Loose rice, cold-pressed oil, home-made masala and Namakkal eggs, not only big brands."],
  ["📝", "Order your way.", "Use the app, send a WhatsApp message or voice note, or send a photo of your handwritten list."],
  ["💳", "Pay your way.", "UPI, cash on delivery, or a monthly credit book for regular families."],
  ["🔁", "One-tap monthly list.", "Save your list once and reorder it every month."],
  ["🚚", "Simple delivery rules.", "Minimum order ₹199. Free delivery above ₹499. No handling fee and no small-cart fee."],
  ["🏬", "Pick up if you like.", "Order on the app and collect it ready-packed. No waiting at the counter."],
  ["🪔", "Festival kits.", "Ready-made Pongal and Deepavali kits at a fixed price."],
];

/** Shows the "Why Kadai Veedhi" screen once, on a customer's first visit (not in Admin / seller / rider screens). */
export default function WelcomeIntro({ forceOpen, onClose }) {
  const pathname = usePathname();
  const { t, lang, setLang } = useLang();
  const s = useStoreSettings();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (forceOpen) return setOpen(true);
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (/^\/(admin|seller|rider|login-screen|signin|admin-login|staff-login|rider-login|shop-login|checkout|order-confirmed)/.test(pathname || "")) return;
    try {
      if (!localStorage.getItem(SEEN)) setOpen(true);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps -- decided once per page load
  }, [forceOpen]);

  const close = () => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
    setOpen(false);
    onClose?.();
  };
  if (!open) return null;

  const wa = String(s.whatsapp || "").replace(/\D/g, "");
  const blank = (v, placeholder) => (String(v || "").trim() ? v : placeholder);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} nativeID="welcome-intro">
          <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
            <View style={styles.topRow}>
              <Image source={LOGO} style={{ width: 120, height: 60 }} contentFit="contain" />
              <Pressable onPress={() => setLang(lang === "ta" ? "en" : "ta")} style={styles.lang}>
                <Text style={styles.langText}>{lang === "ta" ? "English" : "தமிழ்"}</Text>
              </Pressable>
            </View>
            <Text style={styles.title}>{t("Kadai Veedhi: your own shop, now on your phone")}</Text>
            <Text style={styles.tamil}>உங்கள் தெரு கடை, இப்போது உங்கள் மொபைலில்</Text>
            <Text style={styles.text}>{t("Order your monthly provisions from a shop you already know. The same quality and the same fair price, with nothing extra hidden in the bill.")}</Text>
            <Text style={styles.h2}>{t("Why order from Kadai Veedhi")}</Text>
            {POINTS.map(([e, head, body]) => (
              <View key={head} style={styles.point}>
                <Text style={styles.emoji}>{e}</Text>
                <Text style={styles.pointText}>
                  <Text style={styles.bold}>{t(head)} </Text>
                  {t(body)}
                </Text>
              </View>
            ))}
            <View style={styles.offer}>
              <Text style={styles.offerText}>🎁 {t("Opening offer: ₹___ off your first app order, or a free ___ on orders above ₹___.")}</Text>
            </View>
            <Text style={styles.small}>
              📲 {t("Download the app")}: {t("Install from this website (menu → Add to Home screen)")} · 💬 {t("WhatsApp orders")}: {wa ? `+${wa}` : "[number]"} · 🌐 {SITE_URL.replace("https://", "")}
            </Text>
            <Text style={styles.small}>
              🏬 {blank(s.address, "[Door no., street], Pallipalayam, Namakkal")} · FSSAI No. {blank(s.fssai, "[14 digits]")} · GSTIN {blank(s.gstin, "[number]")}
            </Text>
            <Pressable nativeID="welcome-start" onPress={close} style={styles.btn}>
              <Text style={styles.btnText}>{t("Start shopping")} →</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 14 },
  sheet: { backgroundColor: "#FCFAEE", borderRadius: 18, width: "100%", maxWidth: 560, maxHeight: "92%" },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  lang: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  langText: { color: COLORS.green, fontWeight: "800" },
  title: { fontSize: 22, fontWeight: "800", color: COLORS.green },
  tamil: { fontSize: 16, fontWeight: "800", color: "#F07A1A" },
  text: { color: COLORS.text, lineHeight: 21 },
  h2: { fontSize: 17, fontWeight: "800", color: COLORS.text, marginTop: 4 },
  point: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  emoji: { fontSize: 18, width: 26 },
  pointText: { flex: 1, color: COLORS.text, lineHeight: 20 },
  bold: { fontWeight: "800" },
  offer: { backgroundColor: "#FFF3CD", borderRadius: 10, padding: 10 },
  offerText: { color: "#856404", fontWeight: "700" },
  small: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 6 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});
