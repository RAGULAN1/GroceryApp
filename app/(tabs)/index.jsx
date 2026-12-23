import { MonthlyListBanner } from "../../components/store/MonthlyList";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import CategoryRow from "../../components/store/CategoryRow";
import PromoCarousel from "../../components/store/PromoCarousel";
import { ProductGrid, ProductRow } from "../../components/store/ProductGrid";
import SectionHeader from "../../components/store/SectionHeader";
import BrandBadge from "../../components/store/BrandBadge";
import ComboCard from "../../components/store/ComboCard";
import { OfferHero } from "../../components/store/OfferCover";
import { priceCombo, useCombos } from "../../lib/combos";
import StorePage from "../../components/store/StorePage";
import TrustStrip from "../../components/store/TrustStrip";
import LocationBar from "../../components/store/LocationPicker";
import { StartShopping } from "../../components/store/NearbyShops";
import { useLoggedIn } from "../../components/store/LoginGate";
import { useMyLocation } from "../../lib/location";
import { useMarketCatalog } from "../../lib/market";
import Seo from "../../components/store/Seo";
import { COLORS, SITE_DESCRIPTION, SITE_URL, STORE } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useCatalog } from "../../lib/catalog";
import { useCategories } from "../../lib/masters";
import { useLang } from "../../lib/i18n";
import { useRecentIds } from "../../lib/recent";
import { brandOf } from "../../lib/brands";
import { slotsOf, useStoreSettings } from "../../lib/storeSettings";
import { CATEGORIES, slugify, getDealProducts, getPopularProducts } from "../../lib/products";

export default function HomeScreen() {
  const router = useRouter();
  const { isWide } = useStoreLayout();
  const goCategory = (name) => router.push({ pathname: "/products", params: { category: name } });

  const catalogue = useCatalog();
  // Logged in with a place chosen: the rows show the products of the live shops in that district
  // (owner's flow 2026-12-23). Visitors still see our catalogue as a showcase (shopping asks to log in).
  const loggedIn = useLoggedIn();
  const loc = useMyLocation();
  const market = useMarketCatalog();
  const inDistrict = !!(loggedIn && loc && market);
  const products = inDistrict ? market : catalogue;
  const settings = useStoreSettings();
  const { t } = useLang();
  // built-in categories, plus new ones from Admin -> Master that have products
  const masterCats = useCategories();
  const homeCats = masterCats.filter((c) => (!inDistrict && CATEGORIES.includes(c)) || products.some((p) => p.category === c.name));
  const recentIds = useRecentIds();
  const combos = useCombos({ activeOnly: true });
  // Offer cover (same as the Offers page): combo prices need hidden products too.
  const allProducts = useCatalog({ includeHidden: true });
  const offerItems = combos.map((combo) => ({ combo, priced: priceCombo(combo, allProducts) }));
  const bestSave = Math.max(0, ...offerItems.map((x) => x.priced.savePercent));
  const seenLine = new Set();
  const bannerLines = offerItems
    .flatMap((x) => x.priced.lines)
    .filter((l) => (seenLine.has(l.product.id) ? false : seenLine.add(l.product.id)));
  // All brands, A to Z
  const topBrands = Object.entries(
    products.reduce((acc, p) => {
      const b = brandOf(p);
      if (b) acc[b] = (acc[b] || 0) + 1;
      return acc;
    }, {}),
  )
    .sort((a, b) => a[0].localeCompare(b[0], "en", { sensitivity: "base" }));
  const recent = recentIds.map((id) => products.find((p) => p.id === id)).filter((p) => p && !p.hidden);
  const popular = getPopularProducts(10, products);
  const deals = getDealProducts(10, products);
  const hasBestsellers = products.some((p) => p.badge === "Bestseller");

  const time = t(settings.deliveryTime || "2 hours");
  const slots = slotsOf(settings);
  const slides = [
    {
      key: "groceries",
      eyebrow: t("Delivered in {time}", { time }),
      title: t("Quality groceries at your doorstep"),
      subtitle: t("{n}+ grocery essentials, delivered to your home.", { n: products.length }),
      cta: t("Shop now"),
      emoji: "🧺",
      bg: "#E8F1E4",
      fg: COLORS.green,
      accent: COLORS.green,
      onPress: () => router.push("/products"),
    },
    {
      key: "millets",
      eyebrow: t("Healthy choice"),
      title: t("Millets - Ragi, Kambu, Thinai & more"),
      subtitle: t("Traditional grains for healthy everyday cooking."),
      cta: t("Shop millets"),
      emoji: "🌿",
      bg: "#FFF3D6",
      fg: "#4A3A12",
      accent: COLORS.terracotta,
      onPress: () => goCategory("Millets"),
    },
    {
      key: "nuts",
      eyebrow: t("Premium picks"),
      title: t("Nuts & dry fruits"),
      subtitle: t("Cashew, almonds, raisins, dates and more."),
      cta: t("Shop nuts"),
      emoji: "🥜",
      bg: "#FBE7DA",
      fg: "#4A2A16",
      accent: COLORS.terracotta,
      onPress: () => goCategory("Nuts & Dry Fruits"),
    },
    {
      key: "home",
      eyebrow: t("Home care"),
      title: t("Cleaning & personal care"),
      subtitle: t("Soaps, detergents and cleaners in one order."),
      cta: t("Shop home care"),
      emoji: "🧼",
      bg: "#E3EEFA",
      fg: "#18324A",
      accent: COLORS.green,
      onPress: () => goCategory("Home Cleaning"),
    },
  ];

  const trust = [
    { icon: "🚚", label: t("Delivery in {time}", { time }) },
    ...(slots.length > 1 ? [{ icon: "🕘", label: t("Slots {first} – {last}", { first: slots[0].split("-")[0].trim(), last: slots.at(-1).split("-").at(-1).trim() }) }] : []),
    { icon: "🌿", label: t("Millets, nuts & masala") },
    { icon: "🛍️", label: t("{n}+ products", { n: products.length }) },
    { icon: "📱", label: t("100% online - order anytime") },
  ];

  const why = [
    { icon: "⏱️", title: t("{time} delivery", { time }), text: t("Order now and get it today, in the slot that suits you.") },
    { icon: "🌾", title: t("Quality staples"), text: t("Rice, dal, millets, masala, oils and nuts, carefully stocked.") },
    settings.freeDeliveryAbove > 0
      ? { icon: "🧾", title: t("Free delivery above ₹{amount}", { amount: settings.freeDeliveryAbove }), text: t("Simple delivery charges, no surprises at checkout.") }
      : settings.distanceDelivery
        ? { icon: "🧾", title: t("Delivery by distance"), text: t("Pay only for the distance - the charge is shown before you order.") }
        : { icon: "🧾", title: t("Flat ₹{fee} delivery", { fee: settings.deliveryFee }), text: t("One simple delivery fee, no surprises at checkout.") },
    { icon: "📱", title: t("Order anytime"), text: t("Shop online 24×7 from your phone - we deliver to your door.") },
  ];

  return (
    <StorePage showAnnouncement>
      <Seo
        path="/"
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "GroceryStore",
          name: STORE.name,
          url: SITE_URL,
          description: SITE_DESCRIPTION,
          currenciesAccepted: "INR",
          paymentAccepted: "Cash, UPI",
          priceRange: "₹",
          image: `${SITE_URL}/icons/icon-512.png`,
          // same details as the Google Business Profile, so Google links the two
          address: { "@type": "PostalAddress", streetAddress: settings.address || undefined, addressLocality: "Pallipalayam", addressRegion: "Tamil Nadu", postalCode: "638008", addressCountry: "IN" },
          areaServed: ["Erode", "Pallipalayam", "Namakkal"],
          ...(settings.phone ? { telephone: settings.phone } : {}),
        }}
      />
      {/* Choose location first, then the shops that deliver there (marketplace) */}
      <View style={[styles.block, { marginTop: 8 }]} nativeID="home-shops">
        <SectionHeader title={t("🛍️ Start shopping")} subtitle={t("Log in, choose your District & Place, then pick a shop or Kadai Veedhi (all shops)")} />
        <View style={{ gap: 10 }}>
          {loggedIn ? <LocationBar /> : null}
          <MonthlyListBanner />
          <StartShopping />
          <Pressable nativeID="home-send-list" onPress={() => router.push("/send-list")} style={{ borderWidth: 1, borderColor: COLORS.green, borderRadius: 12, padding: 12, alignItems: "center", backgroundColor: "#fff" }}>
            <Text style={{ color: COLORS.green, fontWeight: "800" }}>📷🎤 {t("Order by photo of your list or a voice note")} →</Text>
          </Pressable>
          <Pressable nativeID="home-function-order" onPress={() => router.push("/function-order")} style={{ borderWidth: 1, borderColor: COLORS.terracotta, borderRadius: 12, padding: 12, alignItems: "center", backgroundColor: "#fff" }}>
            <Text style={{ color: COLORS.terracotta, fontWeight: "800" }}>🎉 {t("Wedding / function bulk order - get a price")} →</Text>
          </Pressable>
        </View>
      </View>

      <PromoCarousel slides={slides} />

      <View style={styles.block}>
        <TrustStrip items={trust} />
      </View>

      {combos.some((c) => c.festival) ? (
        <View style={styles.block} nativeID="home-festival-kits">
          <SectionHeader title={`🪔 ${t("Festival kits")}`} subtitle={t("Ready-made festival kits at a fixed price.")} actionLabel={t("View all")} onAction={() => router.push("/offers")} />
          <View style={[{ gap: 16 }, isWide && { flexDirection: "row" }]}>
            {combos
              .filter((c) => c.festival)
              .slice(0, isWide ? 2 : 1)
              .map((c) => (
                <View key={c.id} style={isWide ? { flex: 1 } : null}>
                  <ComboCard combo={c} compact />
                </View>
              ))}
          </View>
        </View>
      ) : null}

      {combos.length > 0 && (
        <View style={styles.block}>
          <SectionHeader title={t("🎁 Combo offers")} subtitle={t("Buy together and save")} actionLabel={t("View all")} onAction={() => router.push("/offers")} />
          <OfferHero items={offerItems} bannerLines={bannerLines} bestSave={bestSave} isWide={isWide} onShop={() => router.push("/offers")} />
          <View style={[{ gap: 16, marginTop: 16 }, isWide && { flexDirection: "row" }]}>
            {combos.slice(0, isWide ? 2 : 1).map((c) => (
              <View key={c.id} style={isWide ? { flex: 1 } : null}>
                <ComboCard combo={c} compact />
              </View>
            ))}
          </View>
        </View>
      )}

      {recent.length > 0 && (
        <View style={styles.block}>
          <SectionHeader title={t("Recently viewed")} subtitle={t("Pick up where you left off")} />
          <ProductRow products={recent} cardWidth={isWide ? 200 : 168} />
        </View>
      )}

      <View style={styles.block}>
        <SectionHeader title={t("Shop by category")} actionLabel={t("View all")} onAction={() => router.push("/products")} />
        <CategoryRow categories={homeCats} onSelect={(c) => goCategory(c.name)} />
      </View>


      <View style={styles.block}>
        <SectionHeader
          title={t("Shop by brand")}
          subtitle={t("{n} brands, A to Z", { n: topBrands.length })}
          actionLabel={t("View all brands")}
          onAction={() => router.push("/brands")}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brandRow}>
          {topBrands.map(([b, n]) => (
            <Pressable key={b} onPress={() => router.push(`/brand/${slugify(b)}`)} style={({ hovered }) => [styles.brandChip, hovered && styles.brandChipHover]}>
              <BrandBadge brand={b} products={products} size={56} />
              <Text style={styles.brandName} numberOfLines={1}>
                {b}
              </Text>
              <Text style={styles.brandCount}>{t("{n} products", { n })}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {popular.length > 0 && (
        <View style={styles.block}>
          <SectionHeader
            title={t(hasBestsellers ? "Best sellers" : "Popular picks")}
            subtitle={t("Our customers' everyday favourites")}
            actionLabel={t("View all")}
            onAction={() => router.push("/products")}
          />
          {isWide ? <ProductGrid products={popular} /> : <ProductRow products={popular} cardWidth={168} />}
        </View>
      )}

      {deals.length > 0 && (
        <View style={styles.block}>
          <SectionHeader title={t("Today's deals")} subtitle={t("Save more on these picks")} />
          {isWide ? <ProductGrid products={deals} /> : <ProductRow products={deals} cardWidth={168} />}
        </View>
      )}

      <View style={[styles.promo, isWide && styles.promoWide]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.promoEyebrow}>{t("Monthly groceries, sorted")}</Text>
          <Text style={[styles.promoTitle, isWide && { fontSize: 30 }]}>{t("Build your monthly basket in minutes")}</Text>
          <Text style={styles.promoText}>{t("Browse all categories, add what you need and choose a delivery slot at checkout.")}</Text>
        </View>
        <Text
          style={styles.promoBtn}
          onPress={() => router.push("/products")}
          accessibilityRole="button"
        >
          {t("Start shopping →")}
        </Text>
      </View>

      <View style={styles.block}>
        <SectionHeader title={t("Why shop with {shop}", { shop: settings.shopName })} />
        <View style={styles.whyGrid}>
          {why.map((w) => (
            <View key={w.title} style={[styles.whyCard, { flexBasis: isWide ? "22%" : "46%" }]}>
              <Text style={styles.whyIcon}>{w.icon}</Text>
              <Text style={styles.whyTitle}>{w.title}</Text>
              <Text style={styles.whyText}>{w.text}</Text>
            </View>
          ))}
        </View>
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  brandRow: { gap: 12, paddingBottom: 4 },
  brandChip: { width: 116, alignItems: "center", backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, paddingVertical: 14, paddingHorizontal: 8 },
  brandChipHover: { borderColor: COLORS.terracotta, transform: [{ translateY: -2 }] },
  brandBadge: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  brandBadgeText: { color: "#fff", fontSize: 22, fontWeight: "900" },
  brandName: { fontSize: 14, fontWeight: "800", color: COLORS.text, marginTop: 8 },
  brandCount: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  block: { marginTop: 28 },
  promo: {
    marginTop: 36,
    backgroundColor: COLORS.green,
    borderRadius: 20,
    padding: 22,
    gap: 16,
  },
  promoWide: { flexDirection: "row", alignItems: "center", padding: 40, gap: 32 },
  promoEyebrow: { color: "#F6C9A9", fontSize: 12, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" },
  promoTitle: { color: "#fff", fontSize: 22, fontWeight: "800", marginTop: 6 },
  promoText: { color: "#C9D4C4", fontSize: 14, marginTop: 6, lineHeight: 20 },
  promoBtn: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.terracotta,
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
    overflow: "hidden",
  },
  whyGrid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  whyCard: {
    flexGrow: 1,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
  },
  whyIcon: { fontSize: 28 },
  whyTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text, marginTop: 10 },
  whyText: { fontSize: 13, color: COLORS.muted, marginTop: 4, lineHeight: 19 },
});
