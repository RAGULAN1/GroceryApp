import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { brandOf } from "../../lib/brands";
import { useLang } from "../../lib/i18n";
import { formatPrice, parsePrice } from "../../lib/price";
import { productPath } from "../../lib/products";

/** "per 500g" -> { qty: 500, base: "g" }; handles g/kg/ml/L. */
export function parseUnit(unit) {
  const m = String(unit || "").toLowerCase().match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l|litre|liter)\b/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const u = m[2];
  if (u === "kg") return { qty: n * 1000, base: "g" };
  if (u === "g") return { qty: n, base: "g" };
  if (u === "ml") return { qty: n, base: "ml" };
  return { qty: n * 1000, base: "ml" }; // l / litre
}

/** Price per 100 g/ml (or per kg/L for big packs), e.g. "₹38 / 100g". */
export function unitPriceText(product) {
  const u = parseUnit(product.unit);
  const price = parsePrice(product.price);
  if (!u || !u.qty || !price) return "";
  if (u.qty >= 1000) return `${formatPrice(Math.round((price / u.qty) * 1000))} / ${u.base === "g" ? "kg" : "L"}`;
  return `${formatPrice(Math.round((price / u.qty) * 100))} / 100${u.base}`;
}

/** Table comparing every brand of one product type: brand, pack, price, price per 100g. */
export default function BrandCompare({ products }) {
  const router = useRouter();
  const { t, pName } = useLang();
  const rows = [...products].sort((a, b) => parsePrice(a.price) - parsePrice(b.price));
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("Compare brands")}</Text>
      <View style={[styles.row, styles.head]}>
        <Text style={[styles.cell, styles.th, { flex: 2.2 }]}>{t("Product")}</Text>
        <Text style={[styles.cell, styles.th, { flex: 1 }]}>{t("Pack size")}</Text>
        <Text style={[styles.cell, styles.th, styles.right, { flex: 1 }]}>{t("Price")}</Text>
        <Text style={[styles.cell, styles.th, styles.right, { flex: 1.2 }]}>{t("Per 100g / kg")}</Text>
      </View>
      {rows.map((p, i) => (
        <Pressable
          key={p.id}
          onPress={() => router.push(productPath(p))}
          style={({ hovered }) => [styles.row, i % 2 === 1 && styles.alt, hovered && styles.hover]}
        >
          <View style={[styles.cell, { flex: 2.2 }]}>
            <Text style={styles.brand}>{brandOf(p) || t("Loose / local")}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {pName(p)}
            </Text>
          </View>
          <Text style={[styles.cell, styles.td, { flex: 1 }]}>{String(p.unit || "").replace(/^per\s+/i, "")}</Text>
          <Text style={[styles.cell, styles.td, styles.right, styles.price, { flex: 1 }]}>
            {(p.stock ?? 1) <= 0 ? t("Out of stock") : formatPrice(p.price)}
          </Text>
          <Text style={[styles.cell, styles.td, styles.right, { flex: 1.2 }]}>{unitPriceText(p) || "-"}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 20 },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 9, borderRadius: 8 },
  head: { borderBottomWidth: 1, borderBottomColor: COLORS.border, borderRadius: 0 },
  alt: { backgroundColor: COLORS.cream },
  hover: { backgroundColor: COLORS.greenSoft },
  cell: { paddingHorizontal: 6 },
  th: { fontSize: 11, fontWeight: "800", color: COLORS.muted, textTransform: "uppercase" },
  td: { fontSize: 13, color: COLORS.text },
  right: { textAlign: "right" },
  brand: { fontSize: 11, fontWeight: "800", color: COLORS.terracotta, textTransform: "uppercase" },
  name: { fontSize: 13, color: COLORS.text },
  price: { fontWeight: "800" },
});
