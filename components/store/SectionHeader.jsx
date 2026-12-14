import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";

export default function SectionHeader({ title, subtitle, actionLabel, onAction }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {actionLabel ? (
        <Pressable onPress={onAction} hitSlop={8}>
          {({ hovered }) => <Text style={[styles.action, hovered && styles.actionHover]}>{actionLabel} →</Text>}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", marginBottom: 14, gap: 12 },
  title: { fontSize: 22, fontWeight: "800", color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  action: { fontSize: 14, fontWeight: "700", color: COLORS.terracotta },
  actionHover: { textDecorationLine: "underline" },
});
