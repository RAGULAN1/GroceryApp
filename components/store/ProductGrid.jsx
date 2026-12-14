import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { columnsFor } from "../../hooks/use-store-layout";
import ProductCard from "./ProductCard";

const GAP = 14;

/** Responsive wrapping grid of product cards (2–5 columns depending on width). */
export function ProductGrid({ products }) {
  const [width, setWidth] = useState(0);
  const cols = columnsFor(width);
  const cardWidth = width ? Math.floor((width - GAP * (cols - 1)) / cols) : undefined;

  return (
    <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && products.map((p) => <ProductCard key={p.id} product={p} width={cardWidth} />)}
    </View>
  );
}

/** Single horizontally scrolling row of product cards (home page sections). */
export function ProductRow({ products, cardWidth = 180 }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} width={cardWidth} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  row: { gap: GAP, paddingBottom: 4 },
});
