import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { columnsFor } from "../../hooks/use-store-layout";
import { brandOf } from "../../lib/brands";
import { photoFor } from "../../lib/catalog";
import { useLang } from "../../lib/i18n";
import { getCategory } from "../../lib/products";

/** Tiles for the product types of a category (e.g. Chilli Powder, Turmeric Powder...). */
export default function TypeTiles({ types, category, onSelect }) {
  const { t, lang } = useLang();
  const [width, setWidth] = useState(0);
  const cols = Math.min(columnsFor(width) + 1, 6);
  const gap = 12;
  const tileW = width ? Math.floor((width - gap * (cols - 1)) / cols) : undefined;
  const tint = getCategory(category)?.color || COLORS.greenSoft;

  return (
    <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 &&
        types.map((ty) => {
          const withPhoto = ty.products.find((p) => photoFor(p));
          const photo = withPhoto ? photoFor(withPhoto) : null;
          const brands = new Set(ty.products.map((p) => brandOf(p) || "-")).size;
          return (
            <Pressable
              key={ty.name}
              onPress={() => onSelect(ty.name)}
              style={({ hovered }) => [styles.tile, { width: tileW }, hovered && styles.tileHover]}
              accessibilityRole="button"
            >
              <View style={[styles.img, { backgroundColor: tint }]}>
                {photo ? (
                  <Image source={photo} style={styles.photo} contentFit="cover" />
                ) : (
                  <Text style={styles.emoji}>{ty.products[0]?.emoji || "🛒"}</Text>
                )}
              </View>
              <View style={styles.body}>
                <Text style={styles.name} numberOfLines={2}>
                  {lang === "ta" && ty.ta ? ty.ta : ty.name}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {ty.count > 1
                    ? t(brands > 1 ? "{n} brands" : "{n} items", { n: brands > 1 ? brands : ty.count })
                    : t("1 item")}
                  {Number.isFinite(ty.minPrice) ? `  ·  ${t("from ₹{price}", { price: ty.minPrice })}` : ""}
                </Text>
              </View>
            </Pressable>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, overflow: "hidden" },
  tileHover: { borderColor: COLORS.terracotta, boxShadow: "0 6px 18px rgba(26,46,26,0.10)" },
  img: { aspectRatio: 1.4, alignItems: "center", justifyContent: "center" },
  photo: { width: "100%", height: "100%" },
  emoji: { fontSize: 40 },
  body: { padding: 10 },
  name: { fontSize: 14, fontWeight: "800", color: COLORS.text, minHeight: 36 },
  meta: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
});
