import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { formatPrice } from "../../lib/price";

/** Row of pack-size buttons (250g · 500g · 1kg). The chosen one is filled green. */
export default function SizeChips({ variants, value, onChange, large = false, showPrice = false }) {
  if (!variants?.length) return null;
  return (
    <View style={[styles.row, large && { gap: 8 }]}>
      {variants.map((v) => {
        const on = v.label === value;
        return (
          <Pressable
            key={v.label}
            onPress={(e) => {
              e?.stopPropagation?.(); // inside a product card: don't open the product page
              onChange(v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${v.label} ${formatPrice(v.price)}`}
            style={({ hovered }) => [styles.chip, large && styles.chipLg, on && styles.chipOn, hovered && !on && styles.chipHover]}
          >
            <Text style={[styles.text, large && styles.textLg, on && styles.textOn]}>{v.label}</Text>
            {showPrice ? <Text style={[styles.price, on && styles.textOn]}>{formatPrice(v.price)}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 6 },
  chip: {
    minHeight: 26,
    paddingHorizontal: 8,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  chipLg: { minHeight: 44, minWidth: 70, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipHover: { borderColor: COLORS.green },
  text: { fontSize: 11.5, fontWeight: "700", color: COLORS.text },
  textLg: { fontSize: 15 },
  price: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
  textOn: { color: "#fff" },
});
