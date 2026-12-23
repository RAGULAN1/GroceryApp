import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { hasCustomerSession } from "../../lib/session";
import { RESUME_EVENT } from "./AppRefresher";

// Owner's flow (2026-12-23): Login / Sign up -> choose District & Place -> shops.
// Home, About, Contact and the policies stay open (so Google can list the site); the shopping
// pages below show the login box to visitors who are not logged in.
const MEMBER_PATHS = ["/products", "/shops", "/shop", "/search", "/offers", "/brands", "/brand", "/product", "/product-detail", "/cart", "/checkout", "/order-confirmed"];
export const isOpenPath = (p) => !MEMBER_PATHS.some((m) => p === m || p?.startsWith(`${m}/`));

/** null while checking, then true / false. Re-checks when the page changes. */
export function useLoggedIn() {
  const pathname = usePathname();
  const [loggedIn, setLoggedIn] = useState(null);
  const [resumed, setResumed] = useState(0);
  // Check again when the customer comes back to the app / tab (see AppRefresher).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return undefined;
    const again = () => setResumed((n) => n + 1);
    window.addEventListener(RESUME_EVENT, again);
    return () => window.removeEventListener(RESUME_EVENT, again);
  }, []);
  useEffect(() => {
    let alive = true;
    hasCustomerSession({ force: resumed > 0 })
      .then((ok) => alive && setLoggedIn(ok))
      .catch(() => alive && setLoggedIn(false));
    return () => {
      alive = false;
    };
  }, [pathname, resumed]);
  return loggedIn;
}

/**
 * For buttons like "Add to cart": runs the action only for logged-in visitors.
 * Others are sent to the login page (and come back to this page after logging in).
 *   const requireLogin = useRequireLogin();
 *   onPress={() => requireLogin(add)}
 */
export function useRequireLogin() {
  const router = useRouter();
  const pathname = usePathname();
  return async (action) => {
    if (await hasCustomerSession().catch(() => false)) return action();
    const here = Platform.OS === "web" && typeof window !== "undefined" ? window.location.pathname + window.location.search : pathname;
    router.push({ pathname: "/login-screen", params: { returnTo: here, reason: "cart" } });
  };
}

/** Shown instead of the page content when a visitor who isn't logged in opens a members-only page. */
export function LoginWall({ home = false }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useLang();
  const here = Platform.OS === "web" && typeof window !== "undefined" ? window.location.pathname + window.location.search : pathname;

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={styles.icon}>
          <Ionicons name="lock-closed" size={30} color={COLORS.terracotta} />
        </View>
        <Text style={styles.title}>{t("Please log in to continue")}</Text>
        <Text style={styles.text}>{home ? t("Log in or sign up, then choose your District & Place to see the shops near you.") : t("Log in or create a free account to place your order.")}</Text>
        <View style={styles.perks}>
          {[
            ["🛒", t("Save your cart")],
            ["📦", t("Track your orders")],
            ["🎁", t("Get combo offers")],
          ].map(([e, label]) => (
            <View key={label} style={styles.perk}>
              <Text style={styles.perkEmoji}>{e}</Text>
              <Text style={styles.perkText}>{label}</Text>
            </View>
          ))}
        </View>
        <Pressable
          nativeID="login-wall-btn"
          onPress={() => router.push({ pathname: "/login-screen", params: { returnTo: here } })}
          style={({ hovered }) => [styles.loginBtn, hovered && { opacity: 0.92 }]}
        >
          <Text style={styles.loginText}>{t("Login / Sign up")}</Text>
        </Pressable>
        {home ? null : (
          <Pressable onPress={() => router.replace("/")} hitSlop={6}>
            <Text style={styles.homeLink}>← {t("Back to Home")}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", paddingVertical: 30 },
  card: { width: "100%", maxWidth: 460, backgroundColor: COLORS.white, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, padding: 28, alignItems: "center", gap: 12 },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.terracottaSoft, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "900", color: COLORS.text, textAlign: "center" },
  text: { fontSize: 14, color: COLORS.muted, textAlign: "center", lineHeight: 21 },
  perks: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginVertical: 4 },
  perk: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: COLORS.cream, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  perkEmoji: { fontSize: 14 },
  perkText: { fontSize: 12, fontWeight: "700", color: COLORS.text },
  loginBtn: { alignSelf: "stretch", backgroundColor: COLORS.terracotta, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 4 },
  loginText: { color: "#fff", fontWeight: "900", fontSize: 16 },
  homeLink: { color: COLORS.green, fontWeight: "800", fontSize: 14, marginTop: 4 },
});
