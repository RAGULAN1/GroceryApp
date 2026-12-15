import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS, WIDE_BREAKPOINT } from "../../constants/store";
import { useLang } from "../../lib/i18n";

// "Install the Kadai Veedhi app" prompt (website installed as an app - free, no Play Store).
//  - Android / Chrome / Edge: the browser's own install window opens when "Install" is tapped.
//  - iPhone (Safari): shows how to use Share → "Add to Home Screen" (Apple has no install button).
//  - Not shown inside the installed app, on Admin, or for 7 days after "Not now".
const DISMISS_KEY = "kv_install_dismissed";
const WAIT_DAYS = 7;

let savedPrompt = null; // the browser's install event (it can fire before this component shows)
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    savedPrompt = e;
    window.dispatchEvent(new Event("kv-install-ready"));
  });
  if ("serviceWorker" in navigator) {
    const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register);
  }
}

const isInstalled = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIphone = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !/crios|fxios|edgios/i.test(window.navigator.userAgent);
const recentlyDismissed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < WAIT_DAYS * 86400000;
  } catch {
    return false;
  }
};

export default function InstallAppBanner() {
  const { t } = useLang();
  const pathname = usePathname();
  const [mode, setMode] = useState(null); // null | "prompt" | "ios"
  const [wide, setWide] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web" || isInstalled() || recentlyDismissed()) return undefined;
    setWide(window.innerWidth >= WIDE_BREAKPOINT);
    const ready = () => setMode("prompt");
    if (savedPrompt) ready();
    else if (isIphone()) {
      const id = setTimeout(() => setMode("ios"), 4000); // let the page load first
      return () => clearTimeout(id);
    }
    window.addEventListener("kv-install-ready", ready);
    const installed = () => setMode(null);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("kv-install-ready", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!mode || pathname?.startsWith("/admin")) return null;

  const close = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setMode(null);
  };
  const install = async () => {
    const e = savedPrompt;
    if (!e) return close();
    e.prompt();
    const choice = await e.userChoice.catch(() => null);
    savedPrompt = null;
    if (choice?.outcome === "accepted") setMode(null);
    else close();
  };

  return (
    <View style={[styles.wrap, wide ? styles.wrapWide : styles.wrapPhone]} pointerEvents="box-none">
      <View style={[styles.card, wide && { maxWidth: 420 }]} accessibilityRole="alert">
        <View style={styles.logo}>
          <Text style={{ fontSize: 24 }}>🛒</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("Install the Kadai Veedhi app")}</Text>
          <Text style={styles.text}>
            {mode === "ios" ? t("Tap the Share button ⬆️ below, then \"Add to Home Screen\".") : t("Order faster - opens from your home screen, free.")}
          </Text>
          <View style={styles.btnRow}>
            {mode === "prompt" ? (
              <Pressable style={({ hovered }) => [styles.installBtn, hovered && { opacity: 0.9 }]} onPress={install}>
                <Text style={styles.installText}>📲 {t("Install")}</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.laterBtn} onPress={close}>
              <Text style={styles.laterText}>{mode === "ios" ? t("OK") : t("Not now")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "fixed", left: 0, right: 0, zIndex: 999, paddingHorizontal: 12, alignItems: "center" },
  wrapPhone: { bottom: 76 }, // above the bottom tab bar
  wrapWide: { bottom: 20, alignItems: "flex-end", paddingHorizontal: 20 },
  card: {
    width: "100%",
    maxWidth: 520,
    flexDirection: "row",
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    boxShadow: "0 10px 30px rgba(26,46,26,0.22)",
  },
  logo: { width: 46, height: 46, borderRadius: 12, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  text: { fontSize: 13, color: COLORS.muted, marginTop: 2, lineHeight: 18 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  installBtn: { backgroundColor: COLORS.terracotta, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  installText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  laterBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, borderColor: COLORS.border },
  laterText: { color: COLORS.text, fontWeight: "700", fontSize: 14 },
});
