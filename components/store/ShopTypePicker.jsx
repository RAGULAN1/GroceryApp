import { Pressable, StyleSheet, Text, View } from "react-native";
import { shopTypeInfo } from "../../lib/shopTypes";

/**
 * Chips to choose a shop type: Admin (add / edit shop) and a new shop's sign-up.
 * types = useShopTypes(); value = the type's id ("" = not chosen yet); both = show the Tamil name too.
 * A removed type is not offered, but a shop that already has it keeps its chip.
 */
export default function ShopTypePicker({ types, value, onChange, both = false }) {
  const list = types.filter((t) => t.active || t.id === value);
  if (value && !list.some((t) => t.id === value)) list.push({ ...shopTypeInfo({ shopType: value }, types), id: value });
  return (
    <View style={styles.row}>
      {list.map((t) => (
        <Pressable key={t.id} nativeID={`type-${t.id}`} onPress={() => onChange(t.id)} accessibilityRole="radio" aria-checked={value === t.id} style={[styles.chip, value === t.id && styles.on]}>
          <Text style={[styles.text, value === t.id && { color: "#fff" }]}>
            {t.emoji} {t.name}
            {both && t.nameTa ? ` / ${t.nameTa}` : ""}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { maxWidth: "100%", borderWidth: 1, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#fff" },
  on: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  text: { color: "#1A2E1A", fontWeight: "600" },
});
