import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ProductGrid } from "../../components/store/ProductGrid";
import BrandBadge from "../../components/store/BrandBadge";
import { Chip, ChipRow } from "../../components/store/FilterChips";
import Seo from "../../components/store/Seo";
import StorePage from "../../components/store/StorePage";
import { COLORS } from "../../constants/store";
import { brandOf } from "../../lib/brands";
import { useCatalog } from "../../lib/catalog";
import { useShopView } from "../../lib/market";
import { ShopViewWait } from "../../components/store/NearbyShops";
import { useLang } from "../../lib/i18n";
import { PRODUCTS_DATA, slugify } from "../../lib/products";
import { typeInfo } from "../../lib/types";
import { PRICES, SORTS, filterAndSort, isOnOffer } from "../../lib/productFilters";
import { useAllRatings } from "../../lib/reviews";

// One page per brand: /brand/sakthi, /brand/aachi, ...
export function generateStaticParams() {
  const brands = new Set(PRODUCTS_DATA.map((p) => brandOf(p)).filter(Boolean));
  return [...brands].map((b) => ({ slug: slugify(b) }));
}

/** Brand store: every product of one brand, with instant type tabs (All · Chilli Powder · Pickles ...). */
export default function BrandPage() {
  const { slug } = useLocalSearchParams();
  const router = useRouter();
  // buyers: this brand's products from the live shops in their district (ready-made page: our catalogue)
  const { products, state } = useShopView(useCatalog());
  const { t, lang, catName } = useLang();
  const [tab, setTab] = useState("All");
  const [sort, setSort] = useState("relevance");
  const [price, setPrice] = useState("");
  const [inStock, setInStock] = useState(false);
  const [onOffer, setOnOffer] = useState(false);
  const ratings = useAllRatings();

  const items = useMemo(() => products.filter((p) => slugify(brandOf(p)) === slug), [products, slug]);
  const brand = items[0] ? brandOf(items[0]) : String(slug || "").replace(/-/g, " ");

  // Tabs = product types of this brand, biggest groups first
  const tabs = useMemo(() => {
    const map = new Map();
    for (const p of items) {
      const ti = typeInfo(p);
      const key = ti.name;
      if (!map.has(key)) map.set(key, { name: key, ta: ti.ta, n: 0, category: p.category });
      map.get(key).n += 1;
    }
    return [...map.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [items]);

  const inTab = tab === "All" ? items : items.filter((p) => typeInfo(p).name === tab);
  const shown = filterAndSort(inTab, { price, inStock, onOffer, sort }, ratings);
  const anyFilter = price || inStock || onOffer || sort !== "relevance";
  const hasOffers = items.some(isOnOffer);
  const clearFilters = () => {
    setPrice("");
    setInStock(false);
    setOnOffer(false);
    setSort("relevance");
  };
  const categories = [...new Set(items.map((p) => p.category))];

  if (state === "place" || state === "loading") {
    return (
      <StorePage>
        <ShopViewWait state={state} />
      </StorePage>
    );
  }

  if (items.length === 0) {
    return (
      <StorePage>
        <Seo title="Brand not found" noindex />
        <View style={styles.empty}>
          <Text style={{ fontSize: 44 }}>🔍</Text>
          <Text style={styles.emptyTitle}>{t("No products found")}</Text>
          <Pressable style={styles.btn} onPress={() => router.replace("/products")}>
            <Text style={styles.btnText}>{t("Browse products")}</Text>
          </Pressable>
        </View>
      </StorePage>
    );
  }

  return (
    <StorePage>
      <Seo
        title={`${brand} Products - Buy Online`}
        description={`Buy all ${brand} products online at Kadai Veedhi: ${items
          .slice(0, 6)
          .map((p) => p.name.replace(new RegExp(`^${brand}\\s+`, "i"), ""))
          .join(", ")} and more. Delivered to your door.`}
        path={`/brand/${slug}`}
      />

      <View style={styles.hero}>
        <BrandBadge brand={brand} products={items} size={72} dark />
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>{t("Brand store")}</Text>
          <Text style={styles.brand}>{brand}</Text>
          <Text style={styles.meta}>
            {t("{n} products", { n: items.length })} · {categories.map((c) => catName(c)).join(" · ")}
          </Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {[{ name: "All", n: items.length }, ...tabs].map((x) => {
          const on = tab === x.name;
          return (
            <Pressable key={x.name} onPress={() => setTab(x.name)} style={({ hovered }) => [styles.tab, on && styles.tabOn, hovered && !on && styles.tabHover]}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>
                {x.name === "All" ? t("All") : lang === "ta" && x.ta ? x.ta : x.name}
                <Text style={[styles.tabCount, on && styles.tabTextOn]}>{`  ${x.n}`}</Text>
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.filters}>
        <ChipRow label={t("Sort") + ":"}>
          {SORTS.filter((s) => s.key !== "relevance").map((s) => (
            <Chip key={s.key} label={t(s.label)} active={sort === s.key} tone="green" onPress={() => setSort(sort === s.key ? "relevance" : s.key)} />
          ))}
        </ChipRow>
        <ChipRow label={t("Price") + ":"}>
          {PRICES.map((x) => (
            <Chip key={x.key} label={t(x.label)} active={price === x.key} onPress={() => setPrice(price === x.key ? "" : x.key)} />
          ))}
          <Chip label={t("In stock only")} active={inStock} onPress={() => setInStock(!inStock)} />
          {hasOffers ? <Chip label={t("🏷️ On offer")} active={onOffer} onPress={() => setOnOffer(!onOffer)} /> : null}
          {anyFilter ? <Chip label={t("Clear filters ✕")} onPress={clearFilters} /> : null}
        </ChipRow>
        <Text style={styles.count}>{t("{n} products", { n: shown.length })}</Text>
      </View>

      {shown.length > 0 ? (
        <ProductGrid products={shown} />
      ) : (
        <View style={styles.empty}>
          <Text style={{ fontSize: 40 }}>🔍</Text>
          <Text style={styles.emptyTitle}>{t("No products found")}</Text>
          <Pressable style={styles.btn} onPress={clearFilters}>
            <Text style={styles.btnText}>{t("Clear filters ✕")}</Text>
          </Pressable>
        </View>
      )}
    </StorePage>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    backgroundColor: COLORS.green,
    borderRadius: 20,
    padding: 22,
    marginBottom: 18,
  },
  logo: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.terracotta, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#fff", fontSize: 30, fontWeight: "900" },
  eyebrow: { color: "#F6C9A9", fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  brand: { color: "#fff", fontSize: 30, fontWeight: "900", marginTop: 2 },
  meta: { color: "#C9D4C4", fontSize: 13, marginTop: 4 },
  tabs: { gap: 8, paddingBottom: 12 },
  filters: { gap: 8, marginBottom: 14 },
  count: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  tab: { borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  tabOn: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  tabHover: { borderColor: COLORS.terracotta },
  tabText: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  tabTextOn: { color: "#fff" },
  tabCount: { fontSize: 12, color: COLORS.muted, fontWeight: "600" },
  empty: { alignItems: "center", paddingVertical: 80, gap: 10 },
  emptyTitle: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 12 },
  btnText: { color: "#fff", fontWeight: "800" },
});
