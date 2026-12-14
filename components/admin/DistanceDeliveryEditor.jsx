import * as Location from "expo-location";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { deliveryQuote, hasShopLocation } from "../../lib/storeSettings";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

const parse = (text) => {
  try {
    const v = JSON.parse(text || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

/**
 * Admin -> Store -> Delivery by distance.
 * Edits form.distanceDelivery, shopLat/shopLng, deliveryRates (JSON), minDeliveryCharge, maxDeliveryKm, pincodeKm (JSON).
 */
export default function DistanceDeliveryEditor({ form, set }) {
  const rates = parse(form.deliveryRates);
  const pins = parse(form.pincodeKm);
  const [locating, setLocating] = useState(false);

  const setRates = (rows) => set("deliveryRates")(JSON.stringify(rows));
  const setPins = (rows) => set("pincodeKm")(JSON.stringify(rows));
  const num = (v) => v.replace(/[^\d.]/g, "");

  const useThisLocation = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        showAlert("Location blocked", "Please allow location access, or type the shop's latitude and longitude.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      set("shopLat")(pos.coords.latitude.toFixed(6));
      set("shopLng")(pos.coords.longitude.toFixed(6));
      showAlert("Location set", "Dispatch location filled in. Press Save at the bottom to keep it.");
    } catch {
      showAlert("Could not get location", "Type the latitude and longitude instead (Google Maps → press on your shop → copy the numbers).");
    } finally {
      setLocating(false);
    }
  };

  const example = [2, 5, 8].map((km) => ({ km, q: deliveryQuote({ ...form, freeDeliveryAbove: 0 }, 0, km) }));

  return (
    <View>
      <View style={styles.toggleRow}>
        <Text style={styles.toggleLabel}>📏 Charge delivery by distance (km)</Text>
        <Switch value={!!form.distanceDelivery} onValueChange={set("distanceDelivery")} trackColor={{ true: "#7FB27F" }} thumbColor={form.distanceDelivery ? GREEN : "#ccc"} />
      </View>
      <Text style={styles.hint}>
        {form.distanceDelivery
          ? "ON: delivery charge = distance × rate below. The flat delivery fee above is used only if a customer's distance can't be found."
          : "OFF: every order pays the flat delivery fee above."}
      </Text>

      {form.distanceDelivery ? (
        <>
          {/* Dispatch location */}
          <Text style={styles.subTitle}>1. Dispatch location (where orders are packed and sent from)</Text>
          <Text style={styles.hint}>Stand at the place you send orders from and tap the button, or copy the numbers from Google Maps (long-press on the place).</Text>
          <View style={styles.row}>
            <Cell label="Latitude" value={form.shopLat} onChange={(v) => set("shopLat")(v.replace(/[^\d.-]/g, ""))} />
            <Cell label="Longitude" value={form.shopLng} onChange={(v) => set("shopLng")(v.replace(/[^\d.-]/g, ""))} />
          </View>
          <Pressable style={styles.smallBtn} onPress={useThisLocation} disabled={locating}>
            <Text style={styles.smallBtnText}>{locating ? "Getting location..." : "📍 Use this device's location"}</Text>
          </Pressable>
          {!hasShopLocation(form) ? <Text style={styles.warn}>⚠ Set the dispatch location, or GPS distance can&apos;t be calculated.</Text> : null}

          {/* Rate table */}
          <Text style={styles.subTitle}>2. Rate per km</Text>
          <Text style={styles.hint}>Charge = distance × the rate of the first row the distance fits in.</Text>
          <View style={styles.tableHead}>
            <Text style={[styles.th, { flex: 1 }]}>Up to (km)</Text>
            <Text style={[styles.th, { flex: 1 }]}>₹ per km</Text>
            <View style={{ width: 34 }} />
          </View>
          {rates.map((r, i) => (
            <View key={i} style={styles.tableRow}>
              <TextInput style={[styles.input, { flex: 1 }]} value={String(r.upToKm ?? "")} keyboardType="numeric" placeholder="3" placeholderTextColor="#aaa"
                onChangeText={(v) => setRates(rates.map((x, j) => (j === i ? { ...x, upToKm: num(v) } : x)))} />
              <TextInput style={[styles.input, { flex: 1 }]} value={String(r.perKm ?? "")} keyboardType="numeric" placeholder="5" placeholderTextColor="#aaa"
                onChangeText={(v) => setRates(rates.map((x, j) => (j === i ? { ...x, perKm: num(v) } : x)))} />
              <Pressable style={styles.del} onPress={() => setRates(rates.filter((_, j) => j !== i))} accessibilityLabel="Remove row">
                <Text style={styles.delText}>✕</Text>
              </Pressable>
            </View>
          ))}
          <Pressable style={styles.addRow} onPress={() => setRates([...rates, { upToKm: "", perKm: "" }])}>
            <Text style={styles.addRowText}>+ Add row</Text>
          </Pressable>

          <View style={[styles.row, { marginTop: 10 }]}>
            <Cell label="Minimum charge ₹ (0 = none)" value={String(form.minDeliveryCharge ?? 0)} onChange={(v) => set("minDeliveryCharge")(num(v))} />
            <Cell label="Don't deliver beyond km (0 = no limit)" value={String(form.maxDeliveryKm ?? 0)} onChange={(v) => set("maxDeliveryKm")(num(v))} />
          </View>

          {/* Pincode table */}
          <Text style={styles.subTitle}>3. Pincode → km (backup)</Text>
          <Text style={styles.hint}>Used when a customer doesn&apos;t share GPS location. Enter roughly how far each pincode area is from your shop.</Text>
          <View style={styles.tableHead}>
            <Text style={[styles.th, { flex: 1 }]}>Pincode</Text>
            <Text style={[styles.th, { flex: 1 }]}>Distance (km)</Text>
            <View style={{ width: 34 }} />
          </View>
          {pins.map((r, i) => (
            <View key={i} style={styles.tableRow}>
              <TextInput style={[styles.input, { flex: 1 }]} value={String(r.pincode ?? "")} keyboardType="numeric" maxLength={6} placeholder="600040" placeholderTextColor="#aaa"
                onChangeText={(v) => setPins(pins.map((x, j) => (j === i ? { ...x, pincode: v.replace(/\D/g, "") } : x)))} />
              <TextInput style={[styles.input, { flex: 1 }]} value={String(r.km ?? "")} keyboardType="numeric" placeholder="3" placeholderTextColor="#aaa"
                onChangeText={(v) => setPins(pins.map((x, j) => (j === i ? { ...x, km: num(v) } : x)))} />
              <Pressable style={styles.del} onPress={() => setPins(pins.filter((_, j) => j !== i))} accessibilityLabel="Remove row">
                <Text style={styles.delText}>✕</Text>
              </Pressable>
            </View>
          ))}
          <Pressable style={styles.addRow} onPress={() => setPins([...pins, { pincode: "", km: "" }])}>
            <Text style={styles.addRowText}>+ Add pincode</Text>
          </Pressable>

          {/* Preview */}
          <Text style={styles.subTitle}>Preview</Text>
          {example.map(({ km, q }) => (
            <Text key={km} style={styles.preview}>
              {km} km → {q.mode === "distance" ? `₹${q.fee}  (${km} × ₹${q.rate}${q.fee !== Math.round(km * q.rate) ? `, minimum ₹${form.minDeliveryCharge}` : ""})` : q.mode === "tooFar" ? "not delivered (too far)" : "add rate rows above"}
            </Text>
          ))}
        </>
      ) : null}
    </View>
  );
}

function Cell({ label, value, onChange }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.cellLabel}>{label}</Text>
      <TextInput style={styles.input} value={String(value ?? "")} onChangeText={onChange} keyboardType="numeric" />
    </View>
  );
}

const styles = StyleSheet.create({
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  toggleLabel: { fontSize: 14, fontWeight: "700", color: "#333", flex: 1 },
  hint: { fontSize: 11, color: "#999", marginTop: 3, lineHeight: 16 },
  warn: { fontSize: 12, color: "#856404", fontWeight: "700", marginTop: 6 },
  subTitle: { fontSize: 14, fontWeight: "800", color: GREEN, marginTop: 16 },
  row: { flexDirection: "row", gap: 10, marginTop: 6 },
  cellLabel: { fontSize: 11, fontWeight: "700", color: "#555", marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, padding: 9, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  tableHead: { flexDirection: "row", gap: 8, marginTop: 8, paddingHorizontal: 2 },
  th: { fontSize: 11, fontWeight: "800", color: "#777", textTransform: "uppercase" },
  tableRow: { flexDirection: "row", gap: 8, marginTop: 6, alignItems: "center" },
  del: { width: 34, height: 38, borderRadius: 8, backgroundColor: "#F8D7DA", alignItems: "center", justifyContent: "center" },
  delText: { color: "#721C24", fontWeight: "800" },
  addRow: { marginTop: 8, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#bbb", borderRadius: 8, paddingVertical: 8, alignItems: "center" },
  addRowText: { color: "#555", fontWeight: "700", fontSize: 13 },
  smallBtn: { marginTop: 8, alignSelf: "flex-start", backgroundColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  smallBtnText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  preview: { fontSize: 13, color: ACCENT, fontWeight: "600", marginTop: 4 },
});
