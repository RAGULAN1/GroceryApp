import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { BRAND_LOGOS } from "../../lib/brandImages";
import { brandOf } from "../../lib/brands";
import { photoFor } from "../../lib/catalog";
import { slugify } from "../../lib/products";

/** Picture for a brand: its official logo (assets/brands), else a photo of one of its products, else null. */
export function brandPicture(brand, products = []) {
  const logo = BRAND_LOGOS[slugify(brand)];
  if (logo) return { source: logo, isLogo: true };
  const withPhoto = products.find((p) => brandOf(p) === brand && photoFor(p));
  return withPhoto ? { source: photoFor(withPhoto), isLogo: false } : null;
}

/** Round brand badge: logo / product photo / first letter. */
export default function BrandBadge({ brand, products, size = 48, dark = false }) {
  const pic = brandPicture(brand, products);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (pic) {
    return (
      <View style={[styles.wrap, round, pic.isLogo && styles.logoWrap]}>
        <Image source={pic.source} style={[round, pic.isLogo && { width: size * 0.82, height: size * 0.82 }]} contentFit={pic.isLogo ? "contain" : "cover"} />
      </View>
    );
  }
  return (
    <View style={[styles.letterWrap, round, dark && { backgroundColor: COLORS.terracotta }]}>
      <Text style={[styles.letter, { fontSize: size * 0.45 }]}>{brand.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: "hidden", backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center" },
  logoWrap: { backgroundColor: "#fff" },
  letterWrap: { backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  letter: { color: "#fff", fontWeight: "900" },
});
