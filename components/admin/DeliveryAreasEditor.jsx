import { useLang } from "../../lib/i18n";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { DISTRICT_AREAS, TN_DISTRICTS, parseDeliveryAreas } from "../../lib/deliveryAreas";

const GREEN = "#1A2E1A";

/**
 * Admin -> Store -> "Delivery areas": add a district, then tap the areas you deliver to.
 * Edits form.deliveryAreas (JSON text). Customers then pick District -> Area at checkout.
 */
export default function DeliveryAreasEditor({ form, set }) {
  const { t } = useLang();
  const list = parseDeliveryAreas(form.deliveryAreas);
  const [typed, setTyped] = useState({}); // district -> new area name being typed
  const save = (next) => set("deliveryAreas")(JSON.stringify(next));
  const update = (district, fn) => save(list.map((d) => (d.district === district ? { ...d, areas: fn(d.areas) } : d)));

  const addDistrict = (district) => save([...list, { district, areas: [] }]);
  const removeDistrict = (district) => save(list.filter((d) => d.district !== district));
  const toggle = (district, area) => update(district, (areas) => (areas.includes(area) ? areas.filter((a) => a !== area) : [...areas, area]));
  const addTyped = (district) => {
    const name = String(typed[district] || "").trim().replace(/\s+/g, " ");
    if (!name) return;
    update(district, (areas) => (areas.some((a) => a.toLowerCase() === name.toLowerCase()) ? areas : [...areas, name]));
    setTyped((x) => ({ ...x, [district]: "" }));
  };

  const others = TN_DISTRICTS.filter((d) => !list.some((x) => x.district === d)).sort((a, b) =>
    // districts with ready-made area lists first
    (DISTRICT_AREAS[b] ? 1 : 0) - (DISTRICT_AREAS[a] ? 1 : 0) || a.localeCompare(b),
  );
  const totalAreas = list.reduce((n, d) => n + d.areas.length, 0);

  return (
    <View style={styles.box}>
      <Text style={styles.title}>📍 {t("Delivery areas")}</Text>
      <Text style={styles.hint}>
        {totalAreas
          ? t("{n} area(s) in {d} district(s). At checkout customers choose District → Area; only these can order.", { n: totalAreas, d: list.filter((x) => x.areas.length).length })
          : t("Add a district, then tap the areas you deliver to (green = delivering). Customers choose District → Area at checkout.")}
      </Text>

      {list.map(({ district, areas }) => {
        const all = [...new Set([...(DISTRICT_AREAS[district] || []), ...areas])];
        return (
          <View key={district} style={styles.district}>
            <View style={styles.districtHead}>
              <Text style={styles.districtName}>
                {district} <Text style={styles.count}>({t("{a} of {b}", { a: areas.length, b: all.length })})</Text>
              </Text>
              {all.length > 0 && (
                <Pressable style={styles.smallBtn} onPress={() => update(district, () => (areas.length === all.length ? [] : all))}>
                  <Text style={styles.smallBtnText}>{t(areas.length === all.length ? "None" : "All")}</Text>
                </Pressable>
              )}
              <Pressable style={[styles.smallBtn, { borderColor: "#E5B9B5" }]} onPress={() => removeDistrict(district)} accessibilityLabel={`Remove ${district}`}>
                <Text style={[styles.smallBtnText, { color: "#B3261E" }]}>✕ {t("Remove")}</Text>
              </Pressable>
            </View>
            <View style={styles.chips}>
              {all.map((a) => {
                const on = areas.includes(a);
                return (
                  <Pressable key={a} onPress={() => toggle(district, a)} style={[styles.chip, on && styles.chipOn]} accessibilityState={{ selected: on }}>
                    <Text style={[styles.chipText, on && { color: "#fff" }]}>{on ? "✓ " : ""}{a}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.addRow}>
              <TextInput
                style={styles.input}
                placeholder={t(all.length ? "Area not in the list? Type its name" : "Type an area / town name")}
                placeholderTextColor="#aaa"
                value={typed[district] || ""}
                onChangeText={(v) => setTyped((x) => ({ ...x, [district]: v }))}
                onSubmitEditing={() => addTyped(district)}
              />
              <Pressable style={styles.addBtn} onPress={() => addTyped(district)}>
                <Text style={styles.addBtnText}>+ {t("Add")}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}

      <Text style={[styles.hint, { marginTop: 10, fontWeight: "700", color: "#444" }]}>+ {t("Add a district")}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={styles.districtChips}>
        {others.map((d) => (
          <Pressable key={d} style={styles.chip} onPress={() => addDistrict(d)}>
            <Text style={styles.chipText}>
              {d}
              {DISTRICT_AREAS[d] ? " ★" : ""}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.hint}>{t("★ = area list ready. Other districts: type the area names yourself.")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14, borderWidth: 1, borderColor: "#E6E1D3", borderRadius: 12, padding: 12, backgroundColor: "#FFFDF7" },
  title: { fontSize: 14, fontWeight: "800", color: GREEN },
  hint: { fontSize: 12, color: "#777", marginTop: 4, lineHeight: 17 },
  district: { marginTop: 12, borderTopWidth: 1, borderTopColor: "#EEE9DC", paddingTop: 10 },
  districtHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  districtName: { flex: 1, fontSize: 15, fontWeight: "800", color: GREEN },
  count: { fontSize: 12, color: "#888", fontWeight: "600" },
  smallBtn: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#fff" },
  smallBtnText: { fontSize: 12, fontWeight: "700", color: GREEN },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  districtChips: { gap: 6, paddingVertical: 8 },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#fff" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12.5, color: "#333", fontWeight: "600" },
  addRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  addBtn: { borderWidth: 1.5, borderColor: GREEN, borderRadius: 10, paddingHorizontal: 14, justifyContent: "center" },
  addBtnText: { color: GREEN, fontWeight: "800", fontSize: 13 },
});
