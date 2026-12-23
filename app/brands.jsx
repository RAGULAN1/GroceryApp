import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import BrandBadge from "../components/store/BrandBadge";
import { Chip, ChipRow, SearchBox } from "../components/store/FilterChips";
import { CATEGORIES, slugify } from "../lib/products";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { brandOf } from "../lib/brands";
import { useCatalog } from "../lib/catalog";
import { useShopView } from "../lib/market";
import { ShopViewWait } from "../components/store/NearbyShops";
import { useLang } from "../lib/i18n";

const LETTERS = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const letterOf = (name) => {
  const c = name.charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
};

/** All brands A-Z, with a letter bar (tap a letter to show only those brands). */
export default function BrandsPage() {
  const router = useRouter();
  // buyers: brands of the live shops' products in their district (ready-made page: our catalogue)
  const { products, state } = useShopView(useCatalog());
  const { t, catName } = useLang();
  const [letter, setLetter] = useState("");
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("");

  // [{ name, count }] sorted A-Z
  const brands = useMemo(() => {
    const counts = {};
    products.forEach((p) => {
      const b = brandOf(p);
      if (b && (!cat || p.category === cat)) counts[b] = (counts[b] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  }, [products, cat]);

  const q = search.trim().toLowerCase();
  const groups = useMemo(() => {
    const map = new Map();
    brands.filter((b) => !q || b.name.toLowerCase().includes(q)).forEach((b) => {
      const l = letterOf(b.name);
      if (!map.has(l)) map.set(l, []);
      map.get(l).push(b);
    });
    return LETTERS.filter((l) => map.has(l)).map((l) => ({ letter: l, brands: map.get(l) }));
  }, [brands, q]);

  const available = new Set(groups.map((g) => g.letter));
  const shown = letter ? groups.filter((g) => g.letter === letter) : groups;
  // categories that have at least one brand
  const brandCats = CATEGORIES.filter((c) => products.some((p) => p.category === c.name && brandOf(p)));

  if (state === "place" || state === "loading") {
    return (
      <StorePage>
        <ShopViewWait state={state} />
      </StorePage>
    );
  }

  return (
    <StorePage>
      <Seo
        title="All Brands A-Z"
        path="/brands"
        description={`Shop ${brands.length} grocery brands online at Kadai Veedhi - ${brands
          .slice(0, 12)
          .map((b) => b.name)
          .join(", ")} and more.`}
      />
      <Text style={styles.title}>{t("All brands")}</Text>
      <Text style={styles.sub}>{t("{n} brands, A to Z", { n: brands.length })}</Text>

      <SearchBox value={search} onChange={(v) => { setSearch(v); setLetter(""); }} placeholder={t("Search a brand, e.g. Sakthi")} style={{ marginBottom: 12 }} />
      <ChipRow label={t("Category") + ":"} style={{ paddingBottom: 12 }}>
        <Chip label={t("All")} active={!cat} tone="green" onPress={() => setCat("")} />
        {brandCats.map((c) => (
          <Chip key={c.name} label={`${c.emoji} ${catName(c.name)}`} active={cat === c.name} tone="green" onPress={() => { setCat(cat === c.name ? "" : c.name); setLetter(""); }} />
        ))}
      </ChipRow>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.letters}>
        <Pressable onPress={() => setLetter("")} style={[styles.letter, styles.letterAll, !letter && styles.letterOn]}>
          <Text style={[styles.letterText, !letter && styles.letterTextOn]}>{t("All")}</Text>
        </Pressable>
        {LETTERS.map((l) => {
          const has = available.has(l);
          const on = letter === l;
          return (
            <Pressable key={l} disabled={!has} onPress={() => setLetter(on ? "" : l)} style={[styles.letter, on && styles.letterOn, !has && styles.letterOff]}>
              <Text style={[styles.letterText, on && styles.letterTextOn, !has && styles.letterTextOff]}>{l}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {shown.length === 0 ? <Text style={[styles.sub, { textAlign: "center", paddingVertical: 30 }]}>{t("No brands found")}</Text> : null}
      {shown.map((g) => (
        <View key={g.letter} style={styles.group}>
          <Text style={styles.groupLetter}>{g.letter}</Text>
          <View style={styles.grid}>
            {g.brands.map((b) => (
              <Pressable
                key={b.name}
                onPress={() => router.push(`/brand/${slugify(b.name)}`)}
                style={({ hovered }) => [styles.brand, hovered && styles.brandHover]}
              >
                <BrandBadge brand={b.name} products={products} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.brandName} numberOfLines={1}>
                    {b.name}
                  </Text>
                  <Text style={styles.brandCount}>{t("{n} products", { n: b.count })}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </StorePage>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: "800", color: COLORS.text },
  sub: { fontSize: 14, color: COLORS.muted, marginTop: 2, marginBottom: 14 },
  letters: { gap: 6, paddingBottom: 16 },
  letter: { minWidth: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  letterAll: { paddingHorizontal: 14 },
  letterOn: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  letterOff: { backgroundColor: "transparent", borderColor: "transparent" },
  letterText: { fontSize: 14, fontWeight: "800", color: COLORS.text },
  letterTextOn: { color: "#fff" },
  letterTextOff: { color: "#C9C3B5" },
  group: { marginBottom: 20 },
  groupLetter: { fontSize: 22, fontWeight: "900", color: COLORS.terracotta, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, width: 220, flexGrow: 1, maxWidth: 300, backgroundColor: COLORS.white, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 10 },
  brandHover: { borderColor: COLORS.terracotta },
  badge: { width: 38, height: 38, borderRadius: 19, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#fff", fontSize: 17, fontWeight: "900" },
  brandName: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  brandCount: { fontSize: 12, color: COLORS.muted },
});
