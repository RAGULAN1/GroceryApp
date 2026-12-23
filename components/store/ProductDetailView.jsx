import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { toCartItem } from "./ProductCard";
import { ProductGrid, ProductRow } from "./ProductGrid";
import { useRequireLogin } from "./LoginGate";
import QtyStepper from "./QtyStepper";
import SizeChips from "./SizeChips";
import { customVariant, defaultVariant, looseBase, variantsFor, withVariant } from "../../lib/variants";
import ReviewsSection from "./ReviewsSection";
import Stars from "./Stars";
import SectionHeader from "./SectionHeader";
import Seo, { absoluteImageUrl } from "./Seo";
import StorePage from "./StorePage";
import { COLORS, SITE_URL, STORE } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useCart } from "../../lib/CartContext";
import { discountPercent, formatPrice, parsePrice } from "../../lib/price";
import { getCategory, productPath, slugify } from "../../lib/products";
import { useCatalog } from "../../lib/catalog";
import { useMarketCatalog } from "../../lib/market";
import { useProductPhoto } from "../../lib/customImages";
import { deliveryFeeFor, deliveryRuleText, slotsOf, useStoreSettings } from "../../lib/storeSettings";
import { useLang } from "../../lib/i18n";
import { useToast } from "../../lib/toast";
import { brandOf } from "../../lib/brands";
import { typeInfo, typeOf } from "../../lib/types";
import { addRecent } from "../../lib/recent";
import { useRatingSummary } from "../../lib/reviews";

/** Product page body, shared by /product/<slug> and the older /product-detail?id=<id>. */
export default function ProductDetailView({ product, notInDistrict = "" }) {
  const router = useRouter();
  const { isWide } = useStoreLayout();
  const { addToCart, getQty } = useCart();
  const { t, pName, pAltName, catName, lang } = useLang();
  const { showToast } = useToast();
  const requireLogin = useRequireLogin();
  const [qty, setQty] = useState(1);
  const [size, setSize] = useState("");
  const [otherWeight, setOtherWeight] = useState("");
  const catalogue = useCatalog();
  const market = useMarketCatalog();
  // a shop's item: "similar" rows come from the shops in the buyer's district too
  const products = product?.shopId ? market || [] : catalogue;
  const settings = useStoreSettings();
  const slots = slotsOf(settings);
  const fee = deliveryFeeFor(settings, 0);
  const rating = useRatingSummary(product?.id);
  const photo = useProductPhoto(product);
  useEffect(() => {
    if (product?.id) addRecent(product.id);
    setSize("");
    setOtherWeight("");
  }, [product?.id]);

  if (!product?.name || product.hidden) {
    return (
      <StorePage>
        <Seo title={product?.hidden ? "Not available" : "Product not found"} noindex />
        <View style={styles.notFound}>
          <Text style={{ fontSize: 48 }}>🔍</Text>
          <Text style={styles.notFoundTitle}>
            {product?.hidden
              ? t("This product is not available right now")
              : notInDistrict
                ? t("No live shop in {district} sells this now", { district: notInDistrict })
                : t("Product not found")}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => router.replace("/products")}>
            <Text style={styles.primaryText}>{t("Browse products")}</Text>
          </Pressable>
        </View>
      </StorePage>
    );
  }

  // Pack sizes: the chosen size sets the price shown and the item added to the cart.
  // Loose items: the customer can also type any weight (e.g. 750 g); priced at the same rate per kg / litre.
  const loose = product.shopId ? null : looseBase(product); // shops sell fixed packs
  const typed = customVariant(product, otherWeight);
  const listed = variantsFor(product);
  const variants = typed && !listed.some((v) => v.label === typed.label) ? [...listed, typed] : listed;
  const chosen = variants.find((v) => v.label === size) || defaultVariant(variants);
  const picked = withVariant(product, chosen);
  const off = discountPercent(picked.price, picked.mrp);
  const inCart = getQty(picked.id);
  const cat = getCategory(product.category);
  const soldOut = (product.stock ?? 1) <= 0;
  const brand = brandOf(product);
  const related = products.filter((p) => p.category === product.category && p.id !== product.id && !p.hidden).slice(0, 10);
  const ptype = typeInfo(product);
  const typeLabel = lang === "ta" && ptype.ta ? ptype.ta : ptype.name;
  const sameType = products.filter((p) => p.id !== product.id && !p.hidden && p.category === product.category && typeOf(p) === ptype.name);
  const goType = () => router.push({ pathname: "/products", params: { category: product.category, type: ptype.name } });
  const sameBrand = brand ? products.filter((p) => p.id !== product.id && brandOf(p) === brand && !p.hidden).slice(0, 10) : [];
  const goBrand = () => router.push(`/brand/${slugify(brand)}`);
  // "About this item": facts we know about every product.
  const about = [
    brand ? t("Brand: {brand}", { brand }) : null,
    variants.length
      ? t("Pack sizes: {sizes}", { sizes: variants.map((v) => v.label).join(", ") })
      : product.unit
        ? t("Pack size: {unit}", { unit: String(product.unit).replace(/^per\s+/i, "") })
        : null,
    product.nameTa ? t("Tamil name: {ta}", { ta: product.nameTa }) : null,
    t("Category: {category}", { category: catName(product.category) }),
    product.shopId ? t("Sold by {shop} · delivered by Kadai Veedhi", { shop: product.shopName }) : t("Sold and delivered by {shop}", { shop: settings.shopName }),
    t("Pay at delivery - cash or UPI"),
  ].filter(Boolean);
  const details = [
    [t("Brand"), brand || (product.shopId ? "-" : t("Kadai Veedhi select"))],
    [t("Product"), product.name],
    product.nameTa ? [t("Tamil name"), product.nameTa] : null,
    [t("Pack size"), variants.length ? variants.map((v) => v.label).join(" / ") : String(product.unit || "").replace(/^per\s+/i, "")],
    [t("Category"), catName(product.category)],
    [t("Availability"), soldOut ? t("Out of stock") : t("In stock")],
  ].filter(Boolean);

  const handleAdd = (goToCart) => requireLogin(() => addNow(goToCart));
  const addNow = (goToCart) => {
    if (addToCart(toCartItem(picked), qty) === false) return; // cart has another shop's items - asked first
    if (goToCart) {
      router.push("/cart");
      return;
    }
    showToast(t("{qty} × {name} added to cart", { qty, name: pName(picked) }), { actionLabel: t("View cart"), onAction: () => router.push("/cart") });
    setQty(1);
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/products"));

  const path = productPath(product);
  const seoDescription = `Buy ${product.name} (${product.unit}) online at ${formatPrice(product.price)} from ${STORE.name}. ${
    product.category ? `Shop ${product.category.toLowerCase()} and ` : ""
  }daily groceries delivered in 2 hours.`;
  // Google "Product" structured data: name, picture, price and stock for search results.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: absoluteImageUrl(photo),
    description: seoDescription,
    category: product.category,
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}${path}`,
      priceCurrency: "INR",
      price: String(parsePrice(product.price)),
      availability: soldOut ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      seller: { "@type": "Organization", name: STORE.name },
    },
  };

  return (
    <StorePage showBack={false}>
      <Seo
        title={`${product.name} - ${formatPrice(product.price)} ${product.unit || ""}`.trim()}
        description={seoDescription}
        path={path}
        image={photo}
        type="product"
        jsonLd={jsonLd}
      />
      {/* Breadcrumb */}
      <View style={styles.crumbs}>
        <Pressable onPress={back} style={styles.backBtn} accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={18} color={COLORS.green} />
        </Pressable>
        <Text style={styles.crumb} onPress={() => router.push("/")}>{t("Home")}</Text>
        <Text style={styles.crumbSep}>/</Text>
        {product.category ? (
          <>
            <Text style={styles.crumb} onPress={() => router.push({ pathname: "/products", params: { category: product.category } })}>
              {catName(product.category)}
            </Text>
            <Text style={styles.crumbSep}>/</Text>
            {sameType.length > 0 ? (
              <>
                <Text style={styles.crumb} onPress={goType}>
                  {typeLabel}
                </Text>
                <Text style={styles.crumbSep}>/</Text>
              </>
            ) : null}
          </>
        ) : null}
        <Text style={[styles.crumb, styles.crumbCurrent]} numberOfLines={1}>
          {pName(product)}
        </Text>
      </View>

      <View style={[styles.main, isWide && styles.mainWide]}>
        <View style={[styles.imageBox, { backgroundColor: cat?.color || COLORS.greenSoft }, isWide && { flex: 1 }]}>
          {photo ? (
            <Image source={photo} style={styles.image} contentFit="cover" transition={150} />
          ) : (
            <Text style={{ fontSize: 120 }}>{product.emoji || "🛒"}</Text>
          )}
          {off > 0 && (
            <View style={styles.offTag}>
              <Text style={styles.offText}>{t("{off}% OFF", { off })}</Text>
            </View>
          )}
        </View>

        <View style={[styles.info, isWide && { flex: 1 }]}>
          <View style={styles.tagRow}>
            {product.category ? (
              <View style={styles.catPill}>
                <Text style={styles.catPillText}>
                  {cat?.emoji} {catName(product.category)}
                </Text>
              </View>
            ) : null}
            {product.badge ? (
              <View style={[styles.catPill, { backgroundColor: COLORS.green }]}>
                <Text style={[styles.catPillText, { color: "#fff" }]}>{product.badge}</Text>
              </View>
            ) : null}
          </View>

          {brand ? (
            <Text style={styles.brand} onPress={goBrand}>
              {t("Visit the {brand} store", { brand })}
            </Text>
          ) : null}
          <Text style={[styles.name, isWide && { fontSize: 34 }]}>{pName(product)}</Text>
          {pAltName(product) ? <Text style={styles.altName}>{pAltName(product)}</Text> : null}
          {variants.length ? null : <Text style={styles.unit}>{product.unit}</Text>}
          {rating.count > 0 ? (
            <View style={styles.ratingRow}>
              <Text style={styles.ratingNum}>{rating.average.toFixed(1)}</Text>
              <Stars value={rating.average} size={16} />
              <Text style={styles.ratingCount}>{t(rating.count === 1 ? "{n} rating" : "{n} ratings", { n: rating.count })}</Text>
            </View>
          ) : null}

          {variants.length ? (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.sizeTitle}>{t("Choose pack size")}</Text>
              <SizeChips large showPrice variants={variants} value={chosen?.label} onChange={(v) => setSize(v.label)} />
            </View>
          ) : null}
          {loose ? (
            <View style={styles.otherRow} nativeID="other-weight">
              <Text style={styles.sizeTitle}>⚖️ {t("Other weight")}</Text>
              <TextInput
                nativeID="other-weight-input"
                value={otherWeight}
                onChangeText={(v) => {
                  const clean = v.replace(/\D/g, "").slice(0, 5);
                  setOtherWeight(clean);
                  const cv = customVariant(product, clean);
                  if (cv) setSize(cv.label);
                }}
                keyboardType="number-pad"
                placeholder="750"
                placeholderTextColor="#aaa"
                style={styles.otherInput}
              />
              <Text style={styles.sizeNow}>{loose.kind === "ml" ? "ml" : t("grams")}</Text>
              {otherWeight && !typed ? <Text style={styles.otherHint}>{t("50 to 25000 only")}</Text> : null}
            </View>
          ) : null}

          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatPrice(picked.price)}</Text>
            {variants.length ? <Text style={styles.sizeNow}>{t("for {size}", { size: chosen.label })}</Text> : null}
            {off > 0 && <Text style={styles.mrp}>MRP {formatPrice(picked.mrp)}</Text>}
            {off > 0 && <Text style={styles.save}>{t("Save {amount}", { amount: formatPrice(parsePrice(picked.mrp) - parsePrice(picked.price)) })}</Text>}
          </View>
          <Text style={styles.taxNote}>{t("Inclusive of all taxes")}</Text>
          <Text style={[styles.stock, soldOut && { color: COLORS.danger }]}>{soldOut ? t("Out of stock") : t("In stock")}</Text>

          {soldOut ? (
            <View style={styles.soldOutBox}>
              <Text style={styles.soldOutTitle}>{t("Out of stock")}</Text>
              <Text style={styles.soldOutText}>{t("This item is not available right now. Please check again later.")}</Text>
            </View>
          ) : (
            <>
              <View style={styles.buyRow}>
                <QtyStepper size="lg" qty={qty} onIncrease={() => setQty(qty + 1)} onDecrease={() => setQty(Math.max(1, qty - 1))} />
                <Pressable style={({ hovered }) => [styles.primaryBtn, { flex: 1 }, hovered && { opacity: 0.92 }]} onPress={() => handleAdd(false)}>
                  <Text style={styles.primaryText}>{t("Add to cart · {price}", { price: formatPrice(parsePrice(picked.price) * qty) })}</Text>
                </Pressable>
              </View>
              <Pressable style={({ hovered }) => [styles.secondaryBtn, hovered && { backgroundColor: COLORS.greenSoft }]} onPress={() => handleAdd(true)}>
                <Text style={styles.secondaryText}>{t("Buy now")}</Text>
              </Pressable>
            </>
          )}
          {inCart > 0 && <Text style={styles.inCart}>{t("✓ {n} already in your cart", { n: inCart })}</Text>}

          <View style={styles.perks}>
            {[
              { icon: "time-outline", text: t("Delivery in {time}", { time: t(settings.deliveryTime || "2 hours") }) },
              ...(slots.length ? [{ icon: "calendar-outline", text: t("Delivery slots: {slots}", { slots: slots.length > 1 ? t("{first} to {last}", { first: slots[0], last: slots.at(-1) }) : slots[0] }) }] : []),
              { icon: "bicycle-outline", text: deliveryRuleText(settings).distance ? t("Delivery charge by distance, from ₹{rate}/km", { rate: deliveryRuleText(settings).perKm }) + (settings.freeDeliveryAbove > 0 ? t(" · free above ₹{amount}", { amount: settings.freeDeliveryAbove }) : "") : fee > 0 ? t("₹{fee} delivery", { fee }) + (settings.freeDeliveryAbove > 0 ? t(" · free above ₹{amount}", { amount: settings.freeDeliveryAbove }) : "") : t("Free delivery") },
            ].map((p) => (
              <View key={p.text} style={styles.perk}>
                <Ionicons name={p.icon} size={18} color={COLORS.green} />
                <Text style={styles.perkText}>{p.text}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={[styles.infoBlocks, isWide && { flexDirection: "row", alignItems: "flex-start" }]}>
        <View style={[styles.block, isWide && { flex: 1 }]}>
          <Text style={styles.blockTitle}>{t("About this item")}</Text>
          {about.map((line) => (
            <View key={line} style={styles.bullet}>
              <Text style={styles.bulletDot}>•</Text>
              <Text style={styles.bulletText}>{line}</Text>
            </View>
          ))}
        </View>
        <View style={[styles.block, isWide && { flex: 1 }]}>
          <Text style={styles.blockTitle}>{t("Product details")}</Text>
          {details.map(([k, v], i) => (
            <View key={k} style={[styles.detailRow, i % 2 === 0 && styles.detailRowAlt]}>
              <Text style={styles.detailKey}>{k}</Text>
              <Text style={styles.detailVal}>{v}</Text>
            </View>
          ))}
        </View>
      </View>

      <ReviewsSection product={product} returnTo={path} />

      {sameType.length > 0 && (
        <View style={{ marginTop: 40 }}>
          <SectionHeader
            title={t("Other brands of {type}", { type: typeLabel })}
            subtitle={t("Compare prices and pack sizes")}
            actionLabel={t("Compare all")}
            onAction={goType}
          />
          {isWide ? <ProductGrid products={sameType.slice(0, 4)} /> : <ProductRow products={sameType} cardWidth={168} />}
        </View>
      )}

      {sameBrand.length > 0 && (
        <View style={{ marginTop: 40 }}>
          <SectionHeader title={t("More from {brand}", { brand })} actionLabel={t("View all")} onAction={goBrand} />
          {isWide ? <ProductGrid products={sameBrand.slice(0, 4)} /> : <ProductRow products={sameBrand} cardWidth={168} />}
        </View>
      )}

      {related.length > 0 && (
        <View style={{ marginTop: 40 }}>
          <SectionHeader
            title={t("You may also like")}
            actionLabel={t("View all")}
            onAction={() => router.push({ pathname: "/products", params: { category: product.category } })}
          />
          {isWide ? <ProductGrid products={related.slice(0, 4)} /> : <ProductRow products={related} cardWidth={168} />}
        </View>
      )}
    </StorePage>
  );
}

const styles = StyleSheet.create({
  crumbs: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16, flexWrap: "wrap" },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4,
  },
  crumb: { fontSize: 13, color: COLORS.muted },
  crumbSep: { fontSize: 13, color: "#B8B2A4" },
  crumbCurrent: { color: COLORS.text, fontWeight: "600", flexShrink: 1 },

  main: { gap: 20 },
  mainWide: { flexDirection: "row", gap: 40, alignItems: "flex-start" },
  imageBox: {
    aspectRatio: 1,
    width: "100%",
    maxWidth: 560,
    borderRadius: 20,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  image: { width: "100%", height: "100%" },
  offTag: { position: "absolute", top: 16, left: 16, backgroundColor: COLORS.terracotta, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  offText: { color: "#fff", fontWeight: "800", fontSize: 13 },

  info: { gap: 4 },
  tagRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  catPill: { backgroundColor: COLORS.greenSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  catPillText: { fontSize: 12, color: COLORS.green, fontWeight: "700" },
  name: { fontSize: 26, fontWeight: "800", color: COLORS.text, letterSpacing: -0.4 },
  altName: { fontSize: 16, color: COLORS.muted, marginBottom: 2 },
  unit: { fontSize: 15, color: COLORS.muted },
  brand: { fontSize: 14, color: COLORS.terracotta, fontWeight: "700", marginBottom: 2 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  ratingNum: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  ratingCount: { fontSize: 13, color: COLORS.muted },
  stock: { fontSize: 15, fontWeight: "800", color: "#1F7A3A", marginTop: 8 },
  infoBlocks: { marginTop: 32, gap: 20 },
  block: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 18 },
  blockTitle: { fontSize: 18, fontWeight: "800", color: COLORS.text, marginBottom: 10 },
  bullet: { flexDirection: "row", gap: 8, marginBottom: 6 },
  bulletDot: { color: COLORS.terracotta, fontSize: 15, lineHeight: 22 },
  bulletText: { flex: 1, fontSize: 14, color: "#3A4238", lineHeight: 22 },
  detailRow: { flexDirection: "row", paddingVertical: 9, paddingHorizontal: 10, borderRadius: 6 },
  detailRowAlt: { backgroundColor: COLORS.cream },
  detailKey: { width: 120, fontSize: 13, fontWeight: "700", color: COLORS.muted },
  detailVal: { flex: 1, fontSize: 14, color: COLORS.text },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 10, marginTop: 14, flexWrap: "wrap" },
  price: { fontSize: 32, fontWeight: "800", color: COLORS.text },
  mrp: { fontSize: 16, color: COLORS.muted, textDecorationLine: "line-through" },
  save: { fontSize: 14, color: COLORS.terracotta, fontWeight: "700" },
  sizeTitle: { fontSize: 14, fontWeight: "800", color: COLORS.text },
  sizeNow: { fontSize: 15, color: COLORS.muted, fontWeight: "600" },
  otherRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 10 },
  otherInput: { width: 90, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16, color: COLORS.text, backgroundColor: COLORS.white },
  otherHint: { color: COLORS.danger, fontSize: 12 },
  taxNote: { fontSize: 12, color: COLORS.muted },

  buyRow: { flexDirection: "row", gap: 12, marginTop: 22, alignItems: "center" },
  soldOutBox: { marginTop: 22, backgroundColor: "#F2F0EA", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  soldOutTitle: { fontSize: 16, fontWeight: "800", color: COLORS.muted },
  soldOutText: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  primaryBtn: {
    height: 50,
    borderRadius: 12,
    backgroundColor: COLORS.terracotta,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  primaryText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  secondaryBtn: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.green,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  secondaryText: { color: COLORS.green, fontSize: 16, fontWeight: "800" },
  inCart: { color: COLORS.green, fontSize: 13, fontWeight: "600", marginTop: 10 },

  perks: {
    marginTop: 22,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
  perk: { flexDirection: "row", alignItems: "center", gap: 10 },
  perkText: { fontSize: 14, color: COLORS.text },

  notFound: { alignItems: "center", paddingVertical: 80, gap: 12 },
  notFoundTitle: { fontSize: 20, fontWeight: "800", color: COLORS.text },
});
