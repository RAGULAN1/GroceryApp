// "Pick exact location" map (website). Free: OpenStreetMap map tiles + Leaflet, and
// Nominatim (OpenStreetMap) for place search and for turning the pin into an address.
// The customer moves the map so the pin sits on their door, then taps Confirm.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";

const TN_CENTER = { lat: 11.1271, lng: 78.6569 }; // Tamil Nadu (when we know nothing better)
const NOMINATIM = "https://nominatim.openstreetmap.org";

function loadLeafletCss() {
  if (typeof document === "undefined" || document.getElementById("leaflet-css")) return;
  const link = document.createElement("link");
  link.id = "leaflet-css";
  link.rel = "stylesheet";
  link.href = "/leaflet/leaflet.css";
  document.head.appendChild(link);
}

/** Turns a map point into { address, pincode } using OpenStreetMap (free). */
export async function addressForPoint(lat, lng) {
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=en&zoom=18`);
    const j = await res.json();
    const a = j.address || {};
    const parts = [a.house_number, a.road, a.neighbourhood || a.suburb || a.quarter, a.village || a.town || a.city_district, a.city || a.county]
      .filter(Boolean)
      .filter((v, i, arr) => arr.indexOf(v) === i);
    return { address: parts.join(", "), pincode: (a.postcode || "").replace(/\s/g, "").slice(0, 6) };
  } catch {
    return { address: "", pincode: "" };
  }
}

export default function MapPicker({ visible, initial, fallbackCenter, onClose, onConfirm }) {
  const { t } = useLang();
  const mapRef = useRef(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!visible || Platform.OS !== "web") return undefined;
    let cancelled = false;
    loadLeafletCss();
    (async () => {
      const L = (await import("leaflet")).default;
      // the modal content needs a moment to appear before the map can be drawn
      await new Promise((r) => setTimeout(r, 80));
      const el = document.getElementById("kv-map");
      if (cancelled || !el) return;
      const start = initial || fallbackCenter || TN_CENTER;
      const zoom = initial ? 18 : fallbackCenter ? 14 : 7;
      const map = L.map(el, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], zoom);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      mapRef.current = map;
      setTimeout(() => map.invalidateSize(), 150);
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setResults([]);
      setMsg("");
    };
  }, [visible, initial, fallbackCenter]);

  const goTo = (lat, lng, zoom = 18) => mapRef.current?.setView([lat, lng], zoom);

  const useMyLocation = () => {
    setMsg("");
    if (typeof navigator === "undefined" || !navigator.geolocation) return setMsg(t("Location is not available on this device."));
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false);
        goTo(pos.coords.latitude, pos.coords.longitude);
        setMsg(t("Now move the map so the pin is exactly on your house."));
      },
      () => {
        setBusy(false);
        setMsg(t("Please allow location access, or search your area above."));
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const search = async () => {
    const q = query.trim();
    if (q.length < 3) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`${NOMINATIM}/search?format=jsonv2&countrycodes=in&limit=5&accept-language=en&q=${encodeURIComponent(q)}`);
      const list = await res.json();
      setResults(Array.isArray(list) ? list : []);
      if (!list.length) setMsg(t("No place found. Try a nearby area or landmark name."));
    } catch {
      setMsg(t("Could not search right now. Please move the map by hand."));
    }
    setBusy(false);
  };

  const confirm = async () => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getZoom() < 15) return setMsg(t("Please zoom in closer and put the pin on your house."));
    const c = map.getCenter();
    setBusy(true);
    const found = await addressForPoint(c.lat, c.lng);
    setBusy(false);
    onConfirm({ lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)), ...found });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>📍 {t("Pick your exact location")}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.searchRow}>
            <TextInput
              style={styles.search}
              placeholder={t("Search area, street or landmark")}
              placeholderTextColor="#999"
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={search}
              returnKeyType="search"
            />
            <Pressable style={styles.searchBtn} onPress={search}>
              <Text style={styles.searchBtnText}>{t("Search")}</Text>
            </Pressable>
          </View>
          {results.length ? (
            <View style={styles.results}>
              {results.map((r) => (
                <Pressable
                  key={r.place_id}
                  style={styles.result}
                  onPress={() => {
                    goTo(Number(r.lat), Number(r.lon), 17);
                    setResults([]);
                    setMsg(t("Now move the map so the pin is exactly on your house."));
                  }}
                >
                  <Text style={styles.resultText} numberOfLines={2}>{r.display_name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.mapWrap}>
            {Platform.OS === "web" ? <View nativeID="kv-map" style={StyleSheet.absoluteFill} /> : <Text style={styles.native}>{t("Map works on the website.")}</Text>}
            {/* fixed pin in the middle: the map moves under it */}
            <View style={styles.pinWrap} pointerEvents="none">
              <Text style={styles.pin}>📍</Text>
              <View style={styles.pinShadow} />
            </View>
            <Pressable style={styles.myLocBtn} onPress={useMyLocation}>
              <Text style={styles.myLocText}>🎯 {t("My location")}</Text>
            </Pressable>
          </View>

          {msg ? <Text style={styles.msg}>{msg}</Text> : <Text style={styles.hint}>{t("Drag the map so the pin is on your house, then confirm.")}</Text>}
          <Pressable style={[styles.confirm, busy && { opacity: 0.6 }]} onPress={confirm} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>{t("Confirm this location")}</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end", alignItems: "center" },
  sheet: { width: "100%", maxWidth: 640, maxHeight: "95%", backgroundColor: COLORS.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 14, gap: 10 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  close: { fontSize: 20, color: COLORS.muted, paddingHorizontal: 4 },
  searchRow: { flexDirection: "row", gap: 8 },
  search: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, backgroundColor: COLORS.cream, color: COLORS.text },
  searchBtn: { backgroundColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, justifyContent: "center" },
  searchBtnText: { color: "#fff", fontWeight: "800" },
  results: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, overflow: "hidden" },
  result: { padding: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border, backgroundColor: "#fff" },
  resultText: { fontSize: 13, color: COLORS.text },
  mapWrap: { height: 360, borderRadius: 14, overflow: "hidden", backgroundColor: "#E8E4DA", position: "relative" },
  native: { textAlign: "center", marginTop: 160, color: COLORS.muted },
  pinWrap: { position: "absolute", left: "50%", top: "50%", marginLeft: -18, marginTop: -40, alignItems: "center", zIndex: 1000 },
  pin: { fontSize: 36 },
  pinShadow: { width: 10, height: 4, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.35)", marginTop: -4 },
  myLocBtn: { position: "absolute", right: 10, bottom: 24, zIndex: 1000, backgroundColor: "#fff", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: COLORS.border },
  myLocText: { fontWeight: "800", color: COLORS.text, fontSize: 13 },
  hint: { fontSize: 12, color: COLORS.muted, textAlign: "center" },
  msg: { fontSize: 13, color: COLORS.terracotta, textAlign: "center", fontWeight: "700" },
  confirm: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  confirmText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});
