import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";

/**
 * "← Back" - goes to the previous page. If there is no previous page (link opened directly),
 * it goes to `fallback` (the home page by default). onPress overrides both (e.g. Admin sub-screens).
 */
export default function BackButton({ fallback = "/", onPress, label, style, light }) {
  const router = useRouter();
  const { t } = useLang();
  const goBack = () => {
    if (onPress) return onPress();
    if (router.canGoBack()) router.back();
    else router.replace(fallback);
  };
  const color = light ? "#fff" : COLORS.green;
  return (
    <Pressable
      onPress={goBack}
      accessibilityRole="button"
      accessibilityLabel={label || t("Back")}
      hitSlop={8}
      style={({ hovered, pressed }) => [styles.btn, light && styles.btnLight, (hovered || pressed) && styles.btnHover, style]}
    >
      <Ionicons name="arrow-back" size={18} color={color} />
      <Text style={[styles.text, { color }]}>{label || t("Back")}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },
  btnLight: { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.3)" },
  btnHover: { opacity: 0.85 },
  text: { fontSize: 14, fontWeight: "700" },
});
