import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";

/**
 * Dropdown: a box showing the chosen value; tapping it opens a list to pick from
 * (with a search box when the list is long). Works the same on phones and computers.
 */
export default function SelectBox({ value, options, onChange, placeholder, title, bad, disabled, nativeID }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const shown = q.trim() ? options.filter((o) => o.toLowerCase().includes(q.trim().toLowerCase())) : options;
  const pick = (o) => {
    onChange(o);
    setOpen(false);
    setQ("");
  };

  return (
    <>
      <Pressable
        nativeID={nativeID}
        onPress={() => !disabled && setOpen(true)}
        style={[styles.box, bad && styles.bad, disabled && styles.disabled]}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${value || placeholder}`}
      >
        <Text style={[styles.value, !value && styles.placeholder]} numberOfLines={1}>
          {value || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={disabled ? "#bbb" : COLORS.green} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation?.()}>
            <View style={styles.head}>
              <Text style={styles.title}>{title}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel={t("Close")}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </Pressable>
            </View>
            {options.length > 8 ? (
              <TextInput style={styles.search} placeholder={t("Search")} placeholderTextColor="#999" value={q} onChangeText={setQ} autoFocus />
            ) : null}
            <FlatList
              data={shown}
              keyExtractor={(o) => o}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <Pressable onPress={() => pick(item)} style={({ hovered }) => [styles.option, item === value && styles.optionOn, hovered && styles.optionHover]}>
                  <Text style={[styles.optionText, item === value && { color: COLORS.green, fontWeight: "800" }]}>{item}</Text>
                  {item === value ? <Ionicons name="checkmark" size={18} color={COLORS.green} /> : null}
                </Pressable>
              )}
              ListEmptyComponent={<Text style={styles.empty}>{t("No match")}</Text>}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    backgroundColor: COLORS.white,
  },
  bad: { borderColor: COLORS.danger, borderWidth: 1.5 },
  disabled: { backgroundColor: "#F2F0EA" },
  value: { flex: 1, fontSize: 15, color: COLORS.text },
  placeholder: { color: "#aaa" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", padding: 16 },
  sheet: { width: "100%", maxWidth: 420, maxHeight: "80%", backgroundColor: COLORS.white, borderRadius: 16, padding: 14 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  search: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, marginBottom: 8, color: COLORS.text },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, paddingHorizontal: 10, borderRadius: 8 },
  optionOn: { backgroundColor: COLORS.greenSoft },
  optionHover: { backgroundColor: "#F6F3EA" },
  optionText: { fontSize: 15, color: COLORS.text },
  empty: { textAlign: "center", color: COLORS.muted, paddingVertical: 20 },
});
