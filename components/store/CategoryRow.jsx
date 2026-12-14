import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";

/** Round category icons with labels. categories: [{ name, emoji, color }] */
export default function CategoryRow({ categories, onSelect, wrap }) {
  const { catName } = useLang();
  const items = categories.map((c) => (
    <Pressable key={c.name} onPress={() => onSelect(c)} style={styles.item} accessibilityRole="button">
      {({ hovered }) => (
        <>
          <View style={[styles.circle, { backgroundColor: c.color }, hovered && styles.circleHover]}>
            <Text style={styles.emoji}>{c.emoji}</Text>
          </View>
          <Text style={[styles.label, hovered && { color: COLORS.terracotta }]} numberOfLines={2}>
            {catName(c.name)}
          </Text>
        </>
      )}
    </Pressable>
  ));

  if (wrap) return <View style={styles.wrap}>{items}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {items}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 14, paddingBottom: 4 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 18, justifyContent: "space-between" },
  item: { width: 84, alignItems: "center" },
  circle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(26,46,26,0.06)",
  },
  circleHover: { transform: [{ scale: 1.06 }], borderColor: COLORS.terracotta },
  emoji: { fontSize: 32 },
  label: { marginTop: 8, fontSize: 12, fontWeight: "600", color: COLORS.text, textAlign: "center", lineHeight: 16 },
});
