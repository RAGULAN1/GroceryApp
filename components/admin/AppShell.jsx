import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useHydrated } from "../../hooks/use-store-layout";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";

// Colours of the work apps (Admin /admin and Shop /shop): dark green side menu, yellow for the open page.
const C = {
  side: "#0E1A12",
  sideLine: "#1F3326",
  text: "#E8EFE9",
  muted: "#8FA596",
  icon: "#F5C518",
  sub: "#34D399",
  active: "#FFC107",
  activeText: "#1A1A1A",
  page: "#F4F6F4",
};
const WIDE = 900; // narrower screens (phones) get a ☰ button and a slide-out menu
const FOLD_KEY = "kv_sidebar_folded";
const LOGO = require("../../assets/images/logo-mark.png");

const leaves = (menu) => menu.flatMap((e) => (e.items ? e.items.map((i) => ({ ...i, group: e.label })) : [e]));

/**
 * Side menu with dropdown groups (like a college ERP menu), for the Admin and Shop apps.
 * menu: [{ key, label, icon } | { key, label, icon, items: [{ key, label, icon, badge? }] }]
 * active = the open item's key; onSelect(item) opens it.
 * Wide screens: menu always on the left, ◫ folds it to icons. Phones: ☰ opens it over the page.
 */
export default function AppShell({ title, subtitle, menu, active, onSelect, right, footer, children }) {
  const { width } = useWindowDimensions();
  const hydrated = useHydrated(); // the built page has no screen size: choose phone / computer layout after it loads
  const wide = hydrated && width >= WIDE;
  const [folded, setFolded] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [open, setOpen] = useState({}); // group key -> open?
  const [q, setQ] = useState("");
  const searchRef = useRef(null);

  useEffect(() => {
    try {
      setFolded(localStorage.getItem(FOLD_KEY) === "1");
    } catch {
      // ignore
    }
  }, []);
  // the group of the open page stays open
  useEffect(() => {
    const g = menu.find((e) => e.items?.some((i) => i.key === active));
    if (g) setOpen((o) => ({ ...o, [g.key]: true }));
  }, [active, menu]);
  // Ctrl+K = search the menu (web)
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setFolded(false);
        if (!wide) setDrawer(true);
        setTimeout(() => searchRef.current?.focus(), 50);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wide]);

  const fold = (v) => {
    setFolded(v);
    try {
      localStorage.setItem(FOLD_KEY, v ? "1" : "0");
    } catch {
      // ignore
    }
  };
  const pick = (item) => {
    onSelect(item);
    setQ("");
    if (!wide) setDrawer(false);
  };
  const sq = q.trim().toLowerCase();
  const found = useMemo(() => (sq ? leaves(menu).filter((i) => `${i.label} ${i.group || ""}`.toLowerCase().includes(sq)) : []), [menu, sq]);
  const small = wide && folded; // icons only

  const Item = ({ item, sub }) => {
    const on = item.key === active;
    return (
      <Pressable
        nativeID={`menu-${item.key}`}
        onPress={() => pick(item)}
        accessibilityRole="menuitem"
        accessibilityLabel={item.label}
        style={({ hovered }) => [styles.item, sub && styles.subItem, small && styles.itemSmall, on && styles.itemOn, hovered && !on && styles.itemHover]}
      >
        <Ionicons name={item.icon || "ellipse-outline"} size={sub ? 17 : 20} color={on ? C.activeText : sub ? C.sub : C.icon} />
        {small ? null : (
          <Text style={[styles.itemText, sub && styles.subText, on && { color: C.activeText, fontWeight: "800" }]} numberOfLines={2}>
            {item.label}
          </Text>
        )}
        {!small && item.badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{item.badge}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  const side = (
    <View style={[styles.side, small ? { width: 68 } : { width: 270 }, !wide && styles.sideDrawer]} nativeID="app-sidebar">
      <View style={[styles.brand, small && { justifyContent: "center", paddingHorizontal: 0 }]}>
        <Image source={LOGO} style={{ width: 38, height: 38 }} contentFit="contain" />
        {small ? null : (
          <View style={{ flex: 1 }}>
            <Text style={styles.brandTitle} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.brandSub} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        )}
        {!wide ? (
          <Pressable onPress={() => setDrawer(false)} accessibilityLabel="Close menu" style={styles.iconBtn}>
            <Ionicons name="close" size={22} color={C.text} />
          </Pressable>
        ) : null}
      </View>
      {small ? (
        <Pressable onPress={() => { fold(false); setTimeout(() => searchRef.current?.focus(), 50); }} style={[styles.item, styles.itemSmall]} accessibilityLabel="Search">
          <Ionicons name="search" size={20} color={C.text} />
        </Pressable>
      ) : (
        <View style={styles.search}>
          <Ionicons name="search" size={17} color={C.muted} />
          <TextInput
            ref={searchRef}
            nativeID="menu-search"
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => found[0] && pick(found[0])}
            placeholder="Search..."
            placeholderTextColor={C.muted}
            style={styles.searchInput}
          />
          {Platform.OS === "web" && wide ? <Text style={styles.kbd}>Ctrl K</Text> : null}
        </View>
      )}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16, gap: 2 }} showsVerticalScrollIndicator={false}>
        {sq ? (
          found.length ? (
            found.map((i) => <Item key={`s-${i.key}`} item={{ ...i, label: i.group ? `${i.label}  ·  ${i.group}` : i.label }} />)
          ) : (
            <Text style={[styles.subText, { padding: 12 }]}>Nothing found</Text>
          )
        ) : (
          menu.map((e) =>
            e.items ? (
              <View key={e.key}>
                <Pressable
                  nativeID={`menu-group-${e.key}`}
                  onPress={() => {
                    if (small) fold(false);
                    setOpen((o) => ({ ...o, [e.key]: small ? true : !o[e.key] }));
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={e.label}
                  accessibilityState={{ expanded: !!open[e.key] }}
                  style={({ hovered }) => [styles.item, small && styles.itemSmall, small && e.items.some((i) => i.key === active) && styles.itemOn, hovered && styles.itemHover]}
                >
                  <Ionicons name={e.icon} size={20} color={small && e.items.some((i) => i.key === active) ? C.activeText : C.icon} />
                  {small ? null : (
                    <>
                      <Text style={[styles.itemText, { fontWeight: "700" }]}>{e.label}</Text>
                      {e.items.some((i) => i.badge) ? <View style={styles.dot} /> : null}
                      <Ionicons name={open[e.key] ? "chevron-down" : "chevron-forward"} size={16} color={C.muted} />
                    </>
                  )}
                </Pressable>
                {open[e.key] && !small ? (
                  <View style={styles.subList}>
                    {e.items.map((i) => (
                      <Item key={i.key} item={i} sub />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Item key={e.key} item={e} />
            ),
          )
        )}
      </ScrollView>
      {footer && !small ? <View style={styles.footer}>{footer}</View> : null}
      {wide ? (
        <Pressable nativeID="menu-fold" onPress={() => fold(!folded)} style={[styles.item, styles.foldBtn, small && styles.itemSmall]} accessibilityLabel={folded ? "Open menu" : "Fold menu"}>
          <Ionicons name={folded ? "chevron-forward-circle-outline" : "chevron-back-circle-outline"} size={20} color={C.muted} />
          {small ? null : <Text style={[styles.subText, { color: C.muted }]}>Fold menu</Text>}
        </Pressable>
      ) : null}
    </View>
  );

  const openLabel = leaves(menu).find((i) => i.key === active)?.label || "";
  return (
    <View style={styles.root}>
      {wide ? side : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.top}>
          {!wide ? (
            <Pressable nativeID="menu-open" onPress={() => setDrawer(true)} style={styles.burger} accessibilityLabel="Open menu">
              <Ionicons name="menu" size={24} color="#1A2E1A" />
            </Pressable>
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.topTitle} numberOfLines={1}>
              {openLabel || title}
            </Text>
            {!wide && subtitle ? (
              <Text style={styles.topSub} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {right}
        </View>
        <View style={styles.page}>{children}</View>
      </View>
      {!wide && drawer ? (
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDrawer(false)} accessibilityLabel="Close menu" />
          {side}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: "row", backgroundColor: C.page, minHeight: Platform.OS === "web" ? "100vh" : undefined },
  side: { backgroundColor: C.side, borderRightWidth: 1, borderRightColor: C.sideLine, paddingHorizontal: 10, paddingTop: 14, paddingBottom: 8, gap: 10, height: Platform.OS === "web" ? "100vh" : "100%", position: Platform.OS === "web" ? "sticky" : "relative", top: 0 },
  sideDrawer: { width: 290, maxWidth: "86%", shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 16, elevation: 12 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 6, paddingBottom: 6 },
  brandTitle: { color: "#fff", fontWeight: "900", fontSize: 17 },
  brandSub: { color: C.sub, fontSize: 12, fontWeight: "700" },
  iconBtn: { padding: 6 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: C.sideLine, backgroundColor: "#132219", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  searchInput: { flex: 1, color: C.text, fontSize: 15, minWidth: 0, outlineStyle: "none" },
  kbd: { color: C.muted, fontSize: 11, borderWidth: 1, borderColor: C.sideLine, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
  itemSmall: { justifyContent: "center", paddingHorizontal: 0 },
  itemOn: { backgroundColor: C.active },
  itemHover: { backgroundColor: "#16291D" },
  itemText: { color: C.text, fontSize: 15, flex: 1 },
  subList: { marginLeft: 20, borderLeftWidth: 1, borderLeftColor: C.sideLine, paddingLeft: 6, gap: 2, marginBottom: 4 },
  subItem: { paddingVertical: 8 },
  subText: { color: "#CFDAD2", fontSize: 14 },
  badge: { backgroundColor: "#E53935", borderRadius: 10, minWidth: 20, paddingHorizontal: 6, paddingVertical: 1, alignItems: "center" },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#E53935" },
  footer: { borderTopWidth: 1, borderTopColor: C.sideLine, paddingTop: 8 },
  foldBtn: { borderTopWidth: 1, borderTopColor: C.sideLine, borderRadius: 0 },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#E4E9E5" },
  burger: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, borderColor: "#DDE5DF", alignItems: "center", justifyContent: "center" },
  topTitle: { fontSize: 19, fontWeight: "900", color: "#1A2E1A" },
  topSub: { fontSize: 12, color: "#6B7B70" },
  page: { flex: 1, minHeight: 0 },
  overlay: { position: Platform.OS === "web" ? "fixed" : "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)", zIndex: 100, flexDirection: "row" },
});
