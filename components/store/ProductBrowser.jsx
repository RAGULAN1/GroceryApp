import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { PRICES, SORTS, filterAndSort } from "../../lib/productFilters";
import { useMyLocation } from "../../lib/location";
import { useMarketCatalog } from "../../lib/market";
import { LocationForm } from "./LocationPicker";
import { useLang } from "../../lib/i18n";
import { CATEGORIES } from "../../lib/products";
import { isOtherTypesCategory, useCategories } from "../../lib/masters";
import { brandOf } from "../../lib/brands";
import { useAllRatings } from "../../lib/reviews";
import { typeInfo, typeOf, typesIn } from "../../lib/types";
import BrandCompare from "./BrandCompare";
import { ProductGrid } from "./ProductGrid";
import TypeTiles from "./TypeTiles";


/**
 * Category filter + sort + product grid.
 * Wide screens: category sidebar on the left. Phones: scrolling category chips.
 */
export default function ProductBrowser({ category, onCategoryChange, query = "", title, type = "", onTypeChange }) {
  const { isWide } = useStoreLayout();
  const [sort, setSort] = useState("relevance");
  const [brand, setBrand] = useState("");
  const [price, setPrice] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [onOffer, setOnOffer] = useState(false);
  const ratings = useAllRatings();
  const selected = category || "All";
  // Products of the live shops in the customer's chosen district (lib/market.js); null while loading
  const market = useMarketCatalog();
  const products = useMemo(() => market || [], [market]);
  const loc = useMyLocation();
  const { t, catName, lang } = useLang();
  const masterCats = useCategories(); // built-in + new ones from Admin -> Master

  const base = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (selected === "All" || p.category === selected) &&
        (!type || typeOf(p) === type) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          (p.nameTa || "").includes(query.trim()) ||
          (p.category || "").toLowerCase().includes(q) ||
          brandOf(p).toLowerCase().includes(q) ||
          catName(p.category).includes(query.trim())),
    );
  }, [products, selected, query, catName, type]);

  // Product types of the selected category (Chilli Powder, Turmeric Powder, ...)
  const types = useMemo(
    () => (selected === "All" ? [] : typesIn(products.filter((p) => p.category === selected), selected)),
    [products, selected],
  );
  const showTypeTiles = !!onTypeChange && selected !== "All" && !query && !type && types.length > 1;
  const typeRow = type ? types.find((x) => x.name === type) || { name: type, ta: typeInfo(base[0]).ta } : null;

  // Brands in the current category/search, most products first.
  const brands = useMemo(() => {
    const counts = {};
    base.forEach((p) => {
      const b = brandOf(p);
      if (b) counts[b] = (counts[b] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n }));
  }, [base]);

  const results = useMemo(
    () => filterAndSort(base.filter((p) => !brand || brandOf(p) === brand), { price, inStock: inStockOnly, onOffer, sort }, ratings),
    [base, brand, price, inStockOnly, onOffer, sort, ratings],
  );

  const clearFilters = () => {
    setBrand("");
    setPrice("");
    setInStockOnly(false);
    setOnOffer(false);
  };
  const anyFilter = brand || price || inStockOnly || onOffer;

  const chip = (label, active, onPress, key) => (
    <Pressable key={key || label} onPress={onPress} style={[styles.fChip, active && styles.fChipOn]}>
      <Text style={[styles.fChipText, active && { color: "#fff" }]}>{label}</Text>
    </Pressable>
  );

  // Phones: filter chips in scrolling rows
  const mobileFilters = (
    <View style={{ gap: 8, marginBottom: 12 }}>
      {brands.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fRow}>
          <Text style={styles.fLabel}>{t("Brand")}:</Text>
          {brands.slice(0, 20).map((b) => chip(b.name, brand === b.name, () => setBrand(brand === b.name ? "" : b.name)))}
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fRow}>
        <Text style={styles.fLabel}>{t("Price")}:</Text>
        {PRICES.map((x) => chip(t(x.label), price === x.key, () => setPrice(price === x.key ? "" : x.key), x.key))}
        {chip(t("In stock only"), inStockOnly, () => setInStockOnly(!inStockOnly), "stock")}
        {chip(t("🏷️ On offer"), onOffer, () => setOnOffer(!onOffer), "offer")}
        {anyFilter ? chip(t("Clear filters ✕"), false, clearFilters, "clear") : null}
      </ScrollView>
    </View>
  );

  // Wide screens: filter sections under the categories in the sidebar
  const sideFilters = (
    <>
      {brands.length > 1 ? (
        <>
          <Text style={[styles.sidebarTitle, { marginTop: 10 }]}>{t("Brand")}</Text>
          {brands.slice(0, 15).map((b) => {
            const on = brand === b.name;
            return (
              <Pressable key={b.name} onPress={() => setBrand(on ? "" : b.name)} style={({ hovered }) => [styles.checkRow, hovered && styles.sideItemHover]}>
                <View style={[styles.checkbox, on && styles.checkboxOn]}>{on ? <Text style={styles.checkMark}>✓</Text> : null}</View>
                <Text style={styles.checkText} numberOfLines={1}>{b.name}</Text>
                <Text style={styles.sideCount}>{b.n}</Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
      <Text style={[styles.sidebarTitle, { marginTop: 10 }]}>{t("Price")}</Text>
      {PRICES.map((x) => {
        const on = price === x.key;
        return (
          <Pressable key={x.key} onPress={() => setPrice(on ? "" : x.key)} style={({ hovered }) => [styles.checkRow, hovered && styles.sideItemHover]}>
            <View style={[styles.checkbox, styles.radio, on && styles.checkboxOn]}>{on ? <Text style={styles.checkMark}>●</Text> : null}</View>
            <Text style={styles.checkText}>{t(x.label)}</Text>
          </Pressable>
        );
      })}
      <Text style={[styles.sidebarTitle, { marginTop: 10 }]}>{t("Availability")}</Text>
      <Pressable onPress={() => setInStockOnly(!inStockOnly)} style={({ hovered }) => [styles.checkRow, hovered && styles.sideItemHover]}>
        <View style={[styles.checkbox, inStockOnly && styles.checkboxOn]}>{inStockOnly ? <Text style={styles.checkMark}>✓</Text> : null}</View>
        <Text style={styles.checkText}>{t("In stock only")}</Text>
      </Pressable>
      <Pressable onPress={() => setOnOffer(!onOffer)} style={({ hovered }) => [styles.checkRow, hovered && styles.sideItemHover]}>
        <View style={[styles.checkbox, onOffer && styles.checkboxOn]}>{onOffer ? <Text style={styles.checkMark}>✓</Text> : null}</View>
        <Text style={styles.checkText}>{t("🏷️ On offer")}</Text>
      </Pressable>
      {anyFilter ? (
        <Pressable onPress={clearFilters} style={{ padding: 10 }}>
          <Text style={{ color: COLORS.terracotta, fontWeight: "700" }}>{t("Clear filters ✕")}</Text>
        </Pressable>
      ) : null}
    </>
  );

  const countFor = (name) =>
    name === "All" ? products.length : products.filter((p) => p.category === name).length;

  // Built-in categories, plus any new category the admin used for a product (emoji / Tamil from Master).
  const extraCats = [...new Set(products.map((p) => p.category).filter((c) => c && !CATEGORIES.some((k) => k.name === c) && !isOtherTypesCategory(c)))].map(
    (name) => masterCats.find((k) => k.name === name) || { name, emoji: "🛒" },
  );
  // only categories the shops have products in (and the one chosen from a link)
  const allCats = [{ name: "All", emoji: "🛍️" }, ...[...CATEGORIES, ...extraCats].filter((c) => c.name === selected || products.some((p) => p.category === c.name))];
  const typeLabel = typeRow ? (lang === "ta" && typeRow.ta ? typeRow.ta : typeRow.name) : "";
  const heading =
    title ||
    (query
      ? t("Results for “{q}”", { q: query })
      : type
        ? typeLabel
        : selected === "All"
          ? t("All Products")
          : showTypeTiles
            ? t("All {category}", { category: catName(selected) })
            : catName(selected));

  // Top of the list: type tiles (category page) or brand comparison + back link (type page)
  const topSection = showTypeTiles ? (
    <View style={{ marginBottom: 24 }}>
      <Text style={styles.title}>{catName(selected)}</Text>
      <Text style={[styles.count, { marginBottom: 12 }]}>{t("Choose a type to see all its brands")}</Text>
      <TypeTiles types={types} category={selected} onSelect={(name) => onTypeChange(name)} />
    </View>
  ) : type ? (
    <View style={{ marginBottom: 8 }}>
      <Pressable onPress={() => onTypeChange?.("")} style={{ alignSelf: "flex-start", marginBottom: 10 }}>
        <Text style={styles.backLink}>{t("← All types in {category}", { category: catName(selected) })}</Text>
      </Pressable>
      {types.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.fRow, { paddingBottom: 14 }]}>
          {types.map((x) => {
            const on = x.name === type;
            return (
              <Pressable key={x.name} onPress={() => onTypeChange?.(x.name)} style={[styles.typeTab, on && styles.typeTabOn]}>
                <Text style={[styles.typeTabText, on && { color: "#fff" }]}>
                  {lang === "ta" && x.ta ? x.ta : x.name} <Text style={[styles.typeTabCount, on && { color: "#F6C9A9" }]}>{x.count}</Text>
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {base.length > 1 ? <BrandCompare products={base} /> : null}
    </View>
  ) : null;

  const sortBar = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
      {SORTS.map((s) => (
        <Pressable key={s.key} onPress={() => setSort(s.key)} style={[styles.sortChip, sort === s.key && styles.sortChipActive]}>
          <Text style={[styles.sortText, sort === s.key && styles.sortTextActive]}>{t(s.label)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );

  // First the place, then the shops' products
  if (loc === null) return <LocationForm />;
  if (market === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 40 }} />;
  if (market.length === 0) {
    return (
      <View style={styles.empty} nativeID="no-district-products">
        <Text style={styles.emptyEmoji}>🏪</Text>
        <Text style={[styles.emptyTitle, { textAlign: "center" }]}>{t("No live shops in {district} yet", { district: loc.district })}</Text>
        <Text style={[styles.emptySub, { textAlign: "center" }]}>{t("Shops may be closed now. Please try later or choose another place.")}</Text>
      </View>
    );
  }

  const grid =
    results.length > 0 ? (
      <ProductGrid products={results} />
    ) : (
      <View style={styles.empty}>
        <Text style={styles.emptyEmoji}>🔍</Text>
        <Text style={styles.emptyTitle}>{t("No products found")}</Text>
        <Text style={styles.emptySub}>{t("Try a different word or category.")}</Text>
      </View>
    );

  if (isWide) {
    return (
      <View style={styles.wideRow}>
        <View style={styles.sidebar}>
          <Text style={styles.sidebarTitle}>{t("Categories")}</Text>
          {allCats.map((c) => {
            const active = selected === c.name;
            return (
              <Pressable
                key={c.name}
                onPress={() => onCategoryChange(c.name)}
                style={({ hovered }) => [styles.sideItem, active && styles.sideItemActive, hovered && !active && styles.sideItemHover]}
              >
                <Text style={styles.sideEmoji}>{c.emoji}</Text>
                <Text style={[styles.sideText, active && styles.sideTextActive]} numberOfLines={1}>
                  {c.name === "All" ? t("All") : catName(c.name)}
                </Text>
                <Text style={[styles.sideCount, active && styles.sideTextActive]}>{countFor(c.name)}</Text>
              </Pressable>
            );
          })}
          {sideFilters}
        </View>

        <View style={{ flex: 1 }}>
          {topSection}
          <View style={styles.headRow}>
            <View>
              <Text style={styles.title}>{heading}</Text>
              <Text style={styles.count}>{t("{n} products", { n: results.length })}</Text>
            </View>
          </View>
          {sortBar}
          {grid}
        </View>
      </View>
    );
  }

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {allCats.map((c) => {
          const active = selected === c.name;
          return (
            <Pressable key={c.name} onPress={() => onCategoryChange(c.name)} style={[styles.chip, active && styles.chipActive]}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {c.emoji} {c.name === "All" ? t("All") : catName(c.name)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {topSection}
      <Text style={styles.title}>{heading}</Text>
      <Text style={[styles.count, { marginBottom: 10 }]}>{t("{n} products", { n: results.length })}</Text>
      {mobileFilters}
      {sortBar}
      {grid}
    </View>
  );
}

const styles = StyleSheet.create({
  wideRow: { flexDirection: "row", gap: 28, alignItems: "flex-start" },
  sidebar: {
    width: 240,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
  },
  typeTab: { borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },
  typeTabOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  typeTabText: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  typeTabCount: { fontSize: 11, color: COLORS.muted },
  backLink: { color: COLORS.terracotta, fontWeight: "800", fontSize: 14 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: "#B8B2A4", alignItems: "center", justifyContent: "center" },
  radio: { borderRadius: 9 },
  checkboxOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  checkMark: { color: "#fff", fontSize: 11, fontWeight: "900", lineHeight: 13 },
  checkText: { flex: 1, fontSize: 14, color: COLORS.text },
  fRow: { gap: 6, alignItems: "center" },
  fLabel: { fontSize: 12, fontWeight: "800", color: COLORS.muted, marginRight: 2 },
  fChip: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  fChipOn: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  fChipText: { fontSize: 12, fontWeight: "600", color: COLORS.text },
  sidebarTitle: { fontSize: 13, fontWeight: "800", color: COLORS.muted, textTransform: "uppercase", letterSpacing: 1, padding: 10 },
  sideItem: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10 },
  sideItemActive: { backgroundColor: COLORS.green },
  sideItemHover: { backgroundColor: COLORS.cream },
  sideEmoji: { fontSize: 18, width: 24, textAlign: "center" },
  sideText: { flex: 1, fontSize: 14, color: COLORS.text, fontWeight: "500" },
  sideTextActive: { color: "#fff", fontWeight: "700" },
  sideCount: { fontSize: 12, color: COLORS.muted },

  headRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 12 },
  title: { fontSize: 26, fontWeight: "800", color: COLORS.text },
  count: { fontSize: 13, color: COLORS.muted, marginTop: 2 },

  sortRow: { gap: 8, marginBottom: 16 },
  sortChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  sortChipActive: { borderColor: COLORS.terracotta, backgroundColor: COLORS.terracottaSoft },
  sortText: { fontSize: 13, color: COLORS.muted, fontWeight: "600" },
  sortTextActive: { color: COLORS.terracotta },

  chipRow: { gap: 8, paddingBottom: 16 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontSize: 13, color: COLORS.text, fontWeight: "600" },
  chipTextActive: { color: "#fff" },

  empty: { alignItems: "center", paddingVertical: 60 },
  emptyEmoji: { fontSize: 44 },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: COLORS.text, marginTop: 10 },
  emptySub: { fontSize: 14, color: COLORS.muted, marginTop: 4 },
});
