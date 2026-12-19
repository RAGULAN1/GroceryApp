import { Pressable, StyleSheet, Text, View } from "react-native";

const DAY = 86400000;
export const daysAgo = (n) => Date.now() - n * DAY;
export const timeOf = (iso) => (iso ? new Date(iso).getTime() || 0 : 0);

/**
 * Admin -> Users: the tabs on top of Shops / Buyers / Delivery riders / Staff,
 * e.g. 🆕 New shops (2) · ✅ Shops live (5) · 💰 Plan payment pending (1) · ● Active · ○ Inactive · All.
 * tabs: [{ key, label, count, hint }]
 */
export default function UserTabs({ tabs, active, onChange }) {
  const current = tabs.find((t) => t.key === active);
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        {tabs.map((t) => {
          const on = t.key === active;
          return (
            <Pressable key={t.key} nativeID={`utab-${t.key}`} onPress={() => onChange(t.key)} style={[styles.tab, on && styles.tabOn]}>
              <Text style={[styles.text, on && styles.textOn]}>{t.label}</Text>
              <View style={[styles.count, on && styles.countOn]}>
                <Text style={[styles.countText, on && { color: "#1A2E1A" }]}>{t.count}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {current?.hint ? <Text style={styles.hint}>{current.hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#fff" },
  tabOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  text: { fontSize: 14, fontWeight: "700", color: "#1A2E1A" },
  textOn: { color: "#fff" },
  count: { minWidth: 24, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 12, backgroundColor: "#F0ECE2", alignItems: "center" },
  countOn: { backgroundColor: "#FFC107" },
  countText: { fontSize: 12, fontWeight: "800", color: "#6B7468" },
  hint: { fontSize: 13, color: "#6B7468" },
});
