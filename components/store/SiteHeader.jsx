import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { usePathname, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS, MAX_WIDTH, STORE } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useCart } from "../../lib/CartContext";
import { formatPrice } from "../../lib/price";
import { useLang } from "../../lib/i18n";
import { useStoreSettings } from "../../lib/storeSettings";
import { EasyModeExit } from "./EasyMode";
import { useEasyMode } from "../../lib/easyMode";

const NAV = [
  { label: "Home", href: "/", match: (p) => p === "/" },
  { label: "🏪 Shops", href: "/shops", match: (p) => p === "/shops" || p === "/shop" },
  { label: "Shop All", href: "/products", match: (p) => p.startsWith("/products") || p.startsWith("/product-detail") },
  { label: "🎁 Offers", href: "/offers", match: (p) => p.startsWith("/offers") },
  { label: "Brands", href: "/brands", match: (p) => p.startsWith("/brand") },
  { label: "My Orders", href: "/login", match: (p) => p === "/login" },
];

/** தமிழ் / English switch. */
export function LanguageToggle({ compact }) {
  const { lang, setLang } = useLang();
  const [easy] = useEasyMode();
  if (easy) return <EasyModeExit compact={compact} />; // easy mode = Tamil only; this button turns it off
  const next = lang === "ta" ? "en" : "ta";
  return (
    <Pressable
      onPress={() => setLang(next)}
      style={({ hovered }) => [styles.langBtn, compact && styles.langBtnCompact, hovered && { borderColor: COLORS.green }]}
      accessibilityLabel={lang === "ta" ? "Switch to English" : "தமிழுக்கு மாற்று"}
    >
      <Text style={styles.langText}>{lang === "ta" ? "English" : "தமிழ்"}</Text>
    </Pressable>
  );
}

function Logo({ onPress, compact }) {
  const { t } = useLang();
  return (
    <Pressable onPress={onPress} style={styles.logo} accessibilityRole="link" accessibilityLabel={`${STORE.name} home`}>
      <Image source={require("../../assets/images/logo-mark.png")} style={[styles.logoMark, compact && { width: 40, height: 40 }]} contentFit="contain" />
      <View>
        {/* Name in the logo's colours: Kadai (green) Veedhi (orange) */}
        <Text style={[styles.logoText, compact && { fontSize: 18 }]}>
          Kadai <Text style={styles.logoTextOrange}>Veedhi</Text>
        </Text>
        {!compact && <Text style={styles.logoSub}>{t("Quality groceries, delivered")}</Text>}
      </View>
    </Pressable>
  );
}

function CartButton({ showTotal }) {
  const router = useRouter();
  const { cartCount, cartTotal } = useCart();
  const { t } = useLang();
  return (
    <Pressable
      onPress={() => router.push("/cart")}
      style={({ hovered }) => [styles.cartBtn, showTotal && styles.cartBtnWide, hovered && { opacity: 0.9 }]}
      accessibilityLabel={`Cart, ${cartCount} items`}
    >
      <View>
        <Ionicons name="bag-handle-outline" size={22} color={showTotal ? "#fff" : COLORS.green} />
        {cartCount > 0 && (
          <View style={styles.cartBadge}>
            <Text style={styles.cartBadgeText}>{cartCount > 99 ? "99+" : cartCount}</Text>
          </View>
        )}
      </View>
      {showTotal && (
        <View>
          <Text style={styles.cartLabel}>{cartCount > 0 ? t(cartCount > 1 ? "{n} items" : "{n} item", { n: cartCount }) : t("My Cart")}</Text>
          {cartCount > 0 && <Text style={styles.cartTotal}>{formatPrice(cartTotal)}</Text>}
        </View>
      )}
    </Pressable>
  );
}

/**
 * Top of every store page.
 * Wide screens: logo, menu links, search box, account and cart.
 * Phones: logo, search and cart buttons (the bottom tab bar handles the rest).
 */
export default function SiteHeader({ searchValue, onSearchChange, autoFocusSearch }) {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { isWide, width } = useStoreLayout();
  // smaller computer screens: shorter menu so the search box and cart still fit
  const roomy = width >= 1240;
  const [localQuery, setLocalQuery] = useState("");
  const { t } = useLang();
  const [easy] = useEasyMode(); // easy mode: bigger page, so the small search icon is left out (search is in the Shop tab)

  // On the search page the box is controlled by the page; elsewhere it navigates to search.
  const controlled = typeof onSearchChange === "function";
  const query = controlled ? searchValue : localQuery;
  const setQuery = controlled ? onSearchChange : setLocalQuery;
  const submit = () => {
    if (!controlled) router.push({ pathname: "/search", params: query ? { q: query } : {} });
  };

  if (!isWide) {
    return (
      <View style={[styles.mobile, { paddingTop: insets.top + 10 }]}>
        <View style={styles.mobileRow}>
          <Logo compact onPress={() => router.push("/")} />
          <View style={{ flex: 1 }} />
          {pathname !== "/search" && !easy && (
            <Pressable onPress={() => router.push("/search")} style={styles.iconBtn} accessibilityLabel="Search">
              <Ionicons name="search" size={20} color={COLORS.green} />
            </Pressable>
          )}
          <LanguageToggle compact />
          <CartButton />
        </View>
        {controlled && (
          <View style={[styles.searchBox, { marginTop: 12 }]}>
            <Ionicons name="search" size={18} color={COLORS.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder={t("Search for rice, dal, cashew…")}
              placeholderTextColor="#9AA196"
              value={query}
              onChangeText={setQuery}
              autoFocus={autoFocusSearch}
              returnKeyType="search"
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={COLORS.muted} />
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.wide}>
      <View style={styles.wideInner}>
        <Logo onPress={() => router.push("/")} />

        <View style={[styles.nav, !roomy && { gap: 14 }]}>
          {NAV.filter((item) => roomy || item.href !== "/login").map((item) => {
            const active = item.match(pathname);
            return (
              <Pressable key={item.href} onPress={() => router.push(item.href)} accessibilityRole="link">
                {({ hovered }) => (
                  <Text style={[styles.navText, (active || hovered) && styles.navTextActive]}>{t(item.label)}</Text>
                )}
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.searchBox, { flex: 1, minWidth: 0, maxWidth: 420 }]}>
          <Ionicons name="search" size={18} color={COLORS.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder={t("Search for rice, dal, cashew…")}
            placeholderTextColor="#9AA196"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submit}
            autoFocus={autoFocusSearch}
            returnKeyType="search"
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={COLORS.muted} />
            </Pressable>
          ) : null}
        </View>

        <Pressable onPress={() => router.push("/login")} style={styles.accountBtn} accessibilityLabel="Account">
          {({ hovered }) => (
            <>
              <Ionicons name="person-circle-outline" size={26} color={COLORS.green} />
              {roomy ? <Text style={[styles.navText, hovered && styles.navTextActive]}>{t("Account")}</Text> : null}
            </>
          )}
        </Pressable>

        <LanguageToggle />
        <CartButton showTotal />
      </View>
    </View>
  );
}

/** Thin green offer/info bar at the very top. */
export function AnnouncementBar({ text }) {
  const settings = useStoreSettings();
  text = text || settings.announcement;
  if (!text) return null;
  return (
    <View style={styles.announce}>
      <Text style={styles.announceText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  announce: { backgroundColor: COLORS.green, paddingVertical: 8, paddingHorizontal: 16, alignItems: "center" },
  announceText: { color: "#F3EBDD", fontSize: 13, fontWeight: "600", textAlign: "center" },

  logo: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoMark: { width: 46, height: 46, borderRadius: 12, backgroundColor: "#FCFAEE" },
  logoText: { fontSize: 20, fontWeight: "800", color: "#1B5E20", letterSpacing: -0.3 },
  logoTextOrange: { color: "#F07A1A" },
  logoSub: { fontSize: 11, color: COLORS.muted, marginTop: -1 },

  mobile: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  mobileRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  langBtn: { borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, height: 40, justifyContent: "center" },
  langBtnCompact: { paddingHorizontal: 9, height: 38 },
  langText: { fontSize: 14, fontWeight: "700", color: COLORS.green },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.cream,
  },

  wide: { backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  wideInner: {
    width: "100%",
    maxWidth: MAX_WIDTH,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 28,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  nav: { flexDirection: "row", gap: 18, flexShrink: 0 },
  navText: { fontSize: 15, fontWeight: "600", color: COLORS.muted },
  navTextActive: { color: COLORS.green },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.cream,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, minWidth: 0, width: "100%", fontSize: 15, color: COLORS.text, height: "100%", outlineStyle: "none" },

  accountBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: "auto" },

  cartBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.cream,
  },
  cartBtnWide: {
    width: "auto",
    flexDirection: "row",
    gap: 10,
    backgroundColor: COLORS.green,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
  },
  cartBadge: {
    position: "absolute",
    top: -6,
    right: -9,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: COLORS.terracotta,
    alignItems: "center",
    justifyContent: "center",
  },
  cartBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  cartLabel: { color: "#DDE7D8", fontSize: 11, fontWeight: "600" },
  cartTotal: { color: "#fff", fontSize: 15, fontWeight: "800" },
});
