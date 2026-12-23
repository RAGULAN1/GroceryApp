import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useCart } from "../../lib/CartContext";
import { getCategory, productPath } from "../../lib/products";
import { useProductPhoto } from "../../lib/customImages";
import { discountPercent, formatPrice } from "../../lib/price";
import { useLang } from "../../lib/i18n";
import { useToast } from "../../lib/toast";
import { brandOf } from "../../lib/brands";
import { useRatingSummary } from "../../lib/reviews";
import { useRequireLogin } from "./LoginGate";
import QtyStepper from "./QtyStepper";
import SizeChips from "./SizeChips";
import { defaultVariant, variantsFor, withVariant } from "../../lib/variants";
import Stars from "./Stars";

/** Converts a catalogue product into the shape stored in the cart. */
export function toCartItem(product) {
  return {
    id: product.id,
    name: product.name,
    nameTa: product.nameTa || "",
    price: "Rs." + product.price,
    mrp: product.mrp || "",
    unit: product.unit,
    category: product.category,
    emoji: product.emoji,
    image: product.image,
    ...(product.productId ? { productId: product.productId, variant: product.variant } : {}),
    ...(product.shopId ? { shopId: product.shopId, shopName: product.shopName, via: product.via } : {}),
    ...(product.gstRate ? { gstRate: product.gstRate, hsn: product.hsn } : {}),
  };
}

/**
 * Product tile: image, optional badge and % off tag, name, unit, price with
 * struck-through MRP, and an "Add" button that turns into a − qty + stepper.
 */
export default function ProductCard({ product, width }) {
  const router = useRouter();
  const { addToCart, updateQty, getQty } = useCart();
  const { showToast } = useToast();
  const { t, pName, pAltName } = useLang();
  // Pack sizes (250g / 500g / 1kg ...): picking one changes the price and what goes in the cart.
  const variants = variantsFor(product);
  const [size, setSize] = useState(() => defaultVariant(variants)?.label || "");
  const picked = withVariant(product, variants.find((v) => v.label === size) || defaultVariant(variants));
  const qty = getQty(picked.id);
  const off = discountPercent(picked.price, picked.mrp);
  const tint = getCategory(product.category)?.color || COLORS.greenSoft;
  const photo = useProductPhoto(product);
  const soldOut = (product.stock ?? 1) <= 0;
  const brand = brandOf(product);
  const rating = useRatingSummary(product.id);

  const requireLogin = useRequireLogin();
  const add = () => requireLogin(addNow);
  const addNow = () => {
    if (addToCart(toCartItem(picked), 1) === false) return; // asked to start a new cart (other shop)
    showToast(t("{name} added to cart", { name: pName(picked) }), {
      actionLabel: t("View cart"),
      onAction: () => router.push("/cart"),
    });
  };

  return (
    <Pressable
      onPress={() => (product.shopId && product.via !== "products" ? null : router.push(productPath(product)))}
      style={({ hovered }) => [styles.card, width ? { width } : null, hovered && styles.cardHover]}
    >
      <View style={[styles.imageWrap, { backgroundColor: tint }]}>
        {photo ? (
          <Image source={photo} style={styles.image} contentFit="cover" transition={150} />
        ) : (
          <Text style={styles.emoji}>{product.emoji || "🛒"}</Text>
        )}
        {product.badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{product.badge}</Text>
          </View>
        ) : null}
        {off > 0 ? (
          <View style={styles.offTag}>
            <Text style={styles.offText}>{t("{off}% OFF", { off })}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        {brand ? (
          <Text style={styles.brand} numberOfLines={1}>
            {brand}
          </Text>
        ) : null}
        <Text style={styles.name} numberOfLines={2}>
          {pName(product)}
        </Text>
        {product.shopId && product.via === "products" ? (
          <Text style={styles.shopTag} numberOfLines={1}>
            🏪 {product.shopName}
          </Text>
        ) : null}
        {pAltName(product) ? (
          <Text style={styles.altName} numberOfLines={1}>
            {pAltName(product)}
          </Text>
        ) : null}
        {rating.count > 0 ? (
          <View style={{ marginTop: 3 }}>
            <Stars value={rating.average} count={rating.count} size={13} />
          </View>
        ) : null}
        {variants.length ? (
          <SizeChips variants={variants} value={size || defaultVariant(variants)?.label} onChange={(v) => setSize(v.label)} />
        ) : (
          <Text style={styles.unit} numberOfLines={1}>
            {product.unit}
          </Text>
        )}

        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatPrice(picked.price)}</Text>
          {off > 0 ? <Text style={styles.mrp}>{formatPrice(picked.mrp)}</Text> : null}
        </View>

        <View style={styles.action}>
          {soldOut ? (
            <View style={[styles.addBtn, styles.soldOut]}>
              <Text style={styles.soldOutText}>{t("Out of stock")}</Text>
            </View>
          ) : qty > 0 ? (
            <QtyStepper qty={qty} onIncrease={() => updateQty(picked.id, 1)} onDecrease={() => updateQty(picked.id, -1)} />
          ) : (
            <Pressable
              onPress={add}
              style={({ hovered }) => [styles.addBtn, hovered && styles.addBtnHover]}
              accessibilityLabel={`${t("Add to cart")}: ${pName(product)}`}
            >
              <Text style={styles.addText}>{t("Add to cart")}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shopTag: { color: "#004085", fontSize: 12, fontWeight: "600", marginTop: 2 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
  },
  cardHover: { borderColor: "#CFC8B6", boxShadow: "0 8px 24px rgba(26,46,26,0.10)" },
  imageWrap: { aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
  emoji: { fontSize: 48 },
  badge: {
    position: "absolute",
    top: 10,
    left: 10,
    backgroundColor: COLORS.green,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  offTag: {
    position: "absolute",
    top: 10,
    right: 10,
    backgroundColor: COLORS.terracotta,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  offText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  body: { padding: 12, flex: 1 },
  name: { fontSize: 14, fontWeight: "600", color: COLORS.text, minHeight: 36, lineHeight: 18 },
  brand: { fontSize: 11, fontWeight: "800", color: COLORS.terracotta, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 },
  altName: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
  unit: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 8 },
  price: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  mrp: { fontSize: 13, color: COLORS.muted, textDecorationLine: "line-through" },
  action: { marginTop: 10 },
  addBtn: {
    height: 38,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.green,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtnHover: { backgroundColor: COLORS.greenSoft },
  addText: { color: COLORS.green, fontSize: 14, fontWeight: "700" },
  soldOut: { borderColor: COLORS.border, backgroundColor: "#F2F0EA" },
  soldOutText: { color: COLORS.muted, fontSize: 13, fontWeight: "700" },
});
