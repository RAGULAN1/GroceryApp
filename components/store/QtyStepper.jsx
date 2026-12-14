import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";

/** − qty + control. `size` is "sm" (cards) or "lg" (product page). */
export default function QtyStepper({ qty, onIncrease, onDecrease, size = "sm", style }) {
  const lg = size === "lg";
  return (
    <View style={[styles.row, lg && styles.rowLg, style]}>
      <Pressable
        onPress={onDecrease}
        style={({ hovered }) => [styles.btn, lg && styles.btnLg, hovered && styles.btnHover]}
        accessibilityLabel="Decrease quantity"
        hitSlop={6}
      >
        <Text style={[styles.sign, lg && styles.signLg]}>−</Text>
      </Pressable>
      <Text style={[styles.qty, lg && styles.qtyLg]}>{qty}</Text>
      <Pressable
        onPress={onIncrease}
        style={({ hovered }) => [styles.btn, lg && styles.btnLg, hovered && styles.btnHover]}
        accessibilityLabel="Increase quantity"
        hitSlop={6}
      >
        <Text style={[styles.sign, lg && styles.signLg]}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.green,
    borderRadius: 10,
    height: 38,
  },
  rowLg: { height: 50, borderRadius: 12, minWidth: 150 },
  btn: { width: 38, height: "100%", alignItems: "center", justifyContent: "center", borderRadius: 10 },
  btnLg: { width: 50 },
  btnHover: { backgroundColor: "rgba(255,255,255,0.12)" },
  sign: { color: "#fff", fontSize: 20, fontWeight: "700", lineHeight: 22 },
  signLg: { fontSize: 24, lineHeight: 26 },
  qty: { color: "#fff", fontSize: 15, fontWeight: "700", minWidth: 24, textAlign: "center" },
  qtyLg: { fontSize: 18 },
});
