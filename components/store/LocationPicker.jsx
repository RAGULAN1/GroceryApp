import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { placesToChoose, setMyLocation, useMyLocation } from "../../lib/location";
import { useApprovedShops } from "../../lib/shops";
import { useStoreSettings } from "../../lib/storeSettings";
import SelectBox from "./SelectBox";

/** Box (or pop-up) to choose District -> Area. Calls onDone(location) after saving. */
export function LocationForm({ onDone, compact }) {
  const { t } = useLang();
  const settings = useStoreSettings();
  const shops = useApprovedShops();
  const saved = useMyLocation();
  const places = placesToChoose(settings, shops);
  const [district, setDistrict] = useState(saved?.district || "");
  const [area, setArea] = useState(saved?.area || "");
  useEffect(() => {
    if (saved) {
      setDistrict(saved.district);
      setArea(saved.area);
    }
  }, [saved]);
  const areas = places.find((p) => p.district === district)?.areas || [];

  const save = async () => {
    if (!district || !area) return;
    const loc = { district, area };
    await setMyLocation(loc);
    onDone?.(loc);
  };

  return (
    <View style={[styles.form, compact && { padding: 0, borderWidth: 0 }]}>
      <Text style={styles.label}>{t("District")}</Text>
      <SelectBox
        nativeID="loc-district"
        title={t("District")}
        value={district}
        options={places.map((p) => p.district)}
        onChange={(v) => {
          setDistrict(v);
          setArea("");
        }}
        placeholder={t("Choose district")}
      />
      <Text style={[styles.label, { marginTop: 10 }]}>{t("Area")}</Text>
      <SelectBox
        nativeID="loc-area"
        title={t("Area")}
        value={area}
        options={areas}
        onChange={setArea}
        placeholder={district ? t("Choose area") : t("Choose district first")}
        disabled={!district}
      />
      <Pressable nativeID="loc-save" onPress={save} style={[styles.btn, !(district && area) && { opacity: 0.5 }]} disabled={!(district && area)}>
        <Text style={styles.btnText}>{t("Show shops near me")}</Text>
      </Pressable>
    </View>
  );
}

/** "📍 Perundurai, Erode  Change" bar that opens the picker. */
export default function LocationBar({ style }) {
  const { t } = useLang();
  const loc = useMyLocation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable nativeID="loc-bar" onPress={() => setOpen(true)} style={[styles.bar, style]} accessibilityRole="button">
        <Text style={styles.pin}>📍</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.barSmall}>{t("Deliver to")}</Text>
          <Text style={styles.barMain} numberOfLines={1}>
            {loc ? `${loc.area}, ${loc.district}` : t("Choose your location")}
          </Text>
        </View>
        <Text style={styles.change}>{loc ? t("Change") : t("Choose")} ▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.title}>{t("Where should we deliver?")}</Text>
            <LocationForm compact onDone={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  form: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 16 },
  label: { fontWeight: "700", color: COLORS.text, marginBottom: 5 },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 10, paddingVertical: 12, alignItems: "center", marginTop: 14 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pin: { fontSize: 20 },
  barSmall: { color: COLORS.muted, fontSize: 12 },
  barMain: { color: COLORS.text, fontWeight: "800", fontSize: 15 },
  change: { color: COLORS.terracotta, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center", padding: 18 },
  sheet: { backgroundColor: COLORS.white, borderRadius: 16, padding: 18, width: "100%", maxWidth: 420 },
  title: { fontSize: 18, fontWeight: "800", color: COLORS.text, marginBottom: 12 },
});
