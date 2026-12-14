import { Pressable, StyleSheet, Text, View } from "react-native";

const GOLD = "#E8A317";

/** ★★★★☆ display. `value` 0-5 (rounded to whole stars), optional count text. */
export default function Stars({ value = 0, size = 14, count, onPressCount }) {
  const full = Math.round(value);
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Text key={i} style={{ fontSize: size, color: i <= full ? GOLD : "#D6D1C4", lineHeight: size + 3 }}>
          ★
        </Text>
      ))}
      {count !== undefined ? (
        <Pressable onPress={onPressCount} disabled={!onPressCount}>
          <Text style={[styles.count, { fontSize: size - 2 }]}>({count})</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Tap-to-choose 1-5 stars (for writing a review). */
export function StarPicker({ value, onChange, size = 30 }) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} onPress={() => onChange(i)} hitSlop={4} accessibilityLabel={`${i} star`}>
          <Text style={{ fontSize: size, color: i <= value ? GOLD : "#D6D1C4" }}>★</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 1 },
  count: { color: "#6B7468", marginLeft: 4 },
});
