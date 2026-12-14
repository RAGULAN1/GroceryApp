import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";

/** One round filter button. */
export function Chip({ label, active, onPress, tone }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ hovered }) => [styles.chip, active && (tone === "green" ? styles.chipOnGreen : styles.chipOn), hovered && !active && styles.chipHover]}
    >
      <Text style={[styles.chipText, active && { color: "#fff" }]}>{label}</Text>
    </Pressable>
  );
}

/** A scrolling row of chips with an optional label in front, e.g. "Price: [Under ₹50] [₹50-₹100] ..." */
export function ChipRow({ label, children, style }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
    </ScrollView>
  );
}

/** Search box with a clear (✕) button. */
export function SearchBox({ value, onChange, placeholder, style }) {
  return (
    <View style={[styles.searchWrap, style]}>
      <Text style={styles.searchIcon}>🔍</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={COLORS.muted} style={styles.search} />
      {value ? (
        <Pressable onPress={() => onChange("")} hitSlop={8}>
          <Text style={styles.clear}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, alignItems: "center", paddingVertical: 2 },
  label: { fontSize: 13, fontWeight: "800", color: COLORS.text, marginRight: 2 },
  chip: { borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  chipOnGreen: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipHover: { borderColor: COLORS.terracotta },
  chipText: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  searchWrap: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 12, paddingHorizontal: 12 },
  searchIcon: { fontSize: 14 },
  search: { flex: 1, paddingVertical: 11, fontSize: 15, color: COLORS.text },
  clear: { fontSize: 15, color: COLORS.muted, fontWeight: "800" },
});
