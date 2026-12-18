import { usePathname } from "expo-router";
import { useEffect } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useEasyMode } from "../../lib/easyMode";
import { useLang } from "../../lib/i18n";
import { useStoreSettings } from "../../lib/storeSettings";

// Pages for the owner, staff, riders and shop owners keep their normal size.
const WORK_PAGE = /^\/(admin|rider|seller|delivery)/;
const ZOOM = "1.25";

/** The shop's number to call: Admin -> Store phone, else the WhatsApp number. */
export function shopCallNumber(s) {
  const n = String(s?.phone || s?.whatsapp || "").replace(/[^\d+]/g, "");
  return n.replace(/\D/g, "").length >= 10 ? n : "";
}

/**
 * Mounted once (app/_layout.jsx). In easy mode: everything 25% bigger, Tamil only,
 * and a big "📞 Call the shop" button on every customer screen.
 */
export default function EasyModeLayer() {
  const [easy] = useEasyMode();
  const { lang, setLang } = useLang();
  const path = usePathname() || "/";
  const s = useStoreSettings();
  const sellerApp = path === "/shop" && typeof window !== "undefined" && !/[?&]id=/.test(window.location.search);
  const on = easy && !WORK_PAGE.test(path) && !sellerApp;

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    document.documentElement.style.zoom = on ? ZOOM : "";
  }, [on]);
  useEffect(() => {
    if (easy && lang !== "ta") setLang("ta"); // Tamil only
  }, [easy, lang, setLang]);

  const phone = shopCallNumber(s);
  if (!on || !phone) return null;
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <Pressable nativeID="easy-call" onPress={() => Linking.openURL(`tel:${phone}`)} style={styles.call} accessibilityRole="button" accessibilityLabel="கடையை அழைக்க / Call the shop">
        <Text style={styles.callText}>📞 கடையை அழைக்க</Text>
      </Pressable>
    </View>
  );
}

/** Switch for the Account page and the footer: "👵 Easy mode". */
export function EasyModeSwitch({ style }) {
  const [easy, setEasy] = useEasyMode();
  const { t } = useLang();
  return (
    <Pressable nativeID="easy-switch" onPress={() => setEasy(!easy)} style={[styles.switch, easy && styles.switchOn, style]} accessibilityRole="switch" accessibilityState={{ checked: easy }}>
      <Text style={[styles.switchTitle, easy && { color: "#fff" }]}>
        {easy ? "☑" : "☐"} 👵 எளிய முறை / Easy mode
      </Text>
      <Text style={[styles.switchSmall, easy && { color: "#E8F5E9" }]}>{t("Big text, Tamil only, and a Call the shop button on every screen.")}</Text>
    </Pressable>
  );
}

/** In the header while easy mode is on (in place of the language button): turn it off. */
export function EasyModeExit({ compact }) {
  const [easy, setEasy] = useEasyMode();
  if (!easy) return null;
  return (
    <Pressable nativeID="easy-exit" onPress={() => setEasy(false)} style={[styles.exit, compact && { paddingHorizontal: 6, paddingVertical: 6 }]} accessibilityLabel="Easy mode off">
      <Text style={styles.exitText}>{compact ? "👵✕" : "👵 ✕"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: Platform.OS === "web" ? "fixed" : "absolute", right: 12, bottom: 86, zIndex: 60 },
  call: { backgroundColor: "#1FA855", borderRadius: 30, paddingHorizontal: 18, paddingVertical: 12, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  callText: { color: "#fff", fontWeight: "900", fontSize: 17 },
  switch: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 12, padding: 12, backgroundColor: COLORS.white, gap: 2 },
  switchOn: { backgroundColor: COLORS.green },
  switchTitle: { color: COLORS.green, fontWeight: "800", fontSize: 16 },
  switchSmall: { color: COLORS.muted, fontSize: 12 },
  exit: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: COLORS.white },
  exitText: { fontWeight: "800", color: COLORS.text },
});
