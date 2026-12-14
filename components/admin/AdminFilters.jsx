import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

/** Admin filter chip. */
export function FChip({ label, active, onPress, color }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && { backgroundColor: color || GREEN, borderColor: color || GREEN }]}>
      <Text style={[styles.chipText, active && { color: "#fff" }]}>{label}</Text>
    </Pressable>
  );
}

/** Scrolling row of chips with a small label in front. */
export function FRow({ label, children }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      {children}
    </ScrollView>
  );
}

/** Search input with ✕. */
export function FSearch({ value, onChange, placeholder }) {
  return (
    <View style={styles.searchWrap}>
      <Text>🔍</Text>
      <TextInput style={styles.search} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#aaa" />
      {value ? (
        <Pressable onPress={() => onChange("")} hitSlop={8}>
          <Text style={styles.clear}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Box holding a set of filters, with "Clear" when any filter is on and a result count. */
export function FilterPanel({ children, active, onClear, count, noun = "results" }) {
  return (
    <View style={styles.panel}>
      {children}
      <View style={styles.footer}>
        {count != null ? <Text style={styles.count}>{`${count} ${noun}`}</Text> : <View />}
        {active ? (
          <Pressable onPress={onClear} hitSlop={6}>
            <Text style={styles.clearAll}>Clear filters ✕</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#eee", padding: 12, gap: 8, marginBottom: 12 },
  row: { gap: 6, alignItems: "center" },
  label: { fontSize: 12, fontWeight: "800", color: "#555", marginRight: 2 },
  chip: { borderWidth: 1.5, borderColor: "#ddd", backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 11, paddingVertical: 6 },
  chipText: { fontSize: 12, fontWeight: "700", color: "#333" },
  searchWrap: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 10, backgroundColor: "#FAFAF7" },
  search: { flex: 1, paddingVertical: 9, fontSize: 14, color: "#222" },
  clear: { color: "#888", fontWeight: "800", fontSize: 14 },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  count: { fontSize: 12, color: "#888", fontWeight: "600" },
  clearAll: { color: ACCENT, fontWeight: "800", fontSize: 12 },
});
