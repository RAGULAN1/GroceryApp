import { ScrollView, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";

/** Row of short selling points ("2-hour delivery", "Fresh daily", ...). items: [{ icon, label }] */
export default function TrustStrip({ items }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {items.map((it) => (
        <View key={it.label} style={styles.pill}>
          <Text style={styles.icon}>{it.icon}</Text>
          <Text style={styles.label}>{it.label}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, flexGrow: 1, justifyContent: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  icon: { fontSize: 16 },
  label: { fontSize: 13, fontWeight: "600", color: COLORS.text },
});
