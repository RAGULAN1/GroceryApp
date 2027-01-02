import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { couponText, deleteCoupon, fetchCoupons, saveCoupon } from "../../lib/coupons";
import { cleanDate } from "../../lib/expiry";
import { useLang } from "../../lib/i18n";
import { SITE_URL } from "../../constants/store";
import DateField from "../DateField";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const EMPTY = { code: "", type: "amount", value: "", maxDiscount: "", minOrder: "", firstOrderOnly: false, validTill: "", active: true, show: true, note: "" };

/**
 * Admin -> 🎁 Combos -> 🎟️ Coupons (owner): first-order offer and seasonal discount codes.
 * With shop = that shop's own coupons (shop screen -> 🎟️ Coupons, in Tamil too): only for orders from its own page.
 */
export default function CouponsPanel({ shop }) {
  const lang = useLang();
  const t = shop ? lang.t : (text) => text;
  const shopId = shop?.id || "";
  const [list, setList] = useState([]);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchCoupons(shopId)
      .then(setList)
      .catch(() => {});
  }, [shopId]);
  const say = (e) => (e.text ? t(e.text, e.vars) : e.message);
  const share = (c) => {
    const ta = couponText(c, (text, vars) => lang.tIn("ta", text, vars));
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`🎟️ ${shop.shopName}\n\nகூப்பன்: *${c.code}*\n${ta}\nஆர்டர் செய்யும்போது இந்தக் குறியீட்டைத் தட்டச்சு செய்யவும்.\n\nCoupon: *${c.code}*\n${couponText(c)}\nType this code at checkout.\n\n${SITE_URL}/shop?id=${shopId}`)}`);
  };
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (c = f) => {
    const validTill = c.validTill ? cleanDate(c.validTill) : "";
    if (c.validTill && !validTill) return showAlert(t("Check the date"), t("Type the date like 31-12-2026."));
    setBusy(true);
    try {
      const saved = await saveCoupon({ ...c, validTill }, shopId);
      setList((l) => [...l.filter((x) => x.code !== saved.code), saved].sort((a, b) => a.code.localeCompare(b.code)));
      if (c === f) setF(EMPTY);
    } catch (e) {
      showAlert(t("Could not save"), say(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.card} nativeID="coupons-panel">
      <Text style={styles.title}>🎟️ {t("Coupons")}</Text>
      <Text style={styles.small}>{t("Customers type the code at checkout. Example: FIRST50 = ₹50 off the first order; PONGAL10 = 10% off, up to ₹100, till a date.")}</Text>
      {shop ? <Text style={styles.small}>{t("Your shop gives this discount. It works only for orders from your own shop page, not for Kadai Veedhi - All shops.")}</Text> : null}
      {shop && !list.length ? <Text style={styles.small} nativeID="coupons-none">{t("No coupons yet.")}</Text> : null}
      {list.map((c) => (
        <View key={c.code} style={styles.row} nativeID={`coupon-${c.code}`}>
          <Text style={[styles.code, !c.active && { opacity: 0.5 }]}>{c.code}</Text>
          <Text style={[styles.small, { flex: 1 }]}>{shop ? `${couponText(c, t)}${c.show ? "" : ` · ${t("not shown on your shop page")}`}` : couponText(c)}</Text>
          {shop && c.active ? (
            <Pressable nativeID={`coupon-share-${c.code}`} onPress={() => share(c)} style={styles.chip}>
              <Text style={styles.chipText}>💬 {t("Share")}</Text>
            </Pressable>
          ) : null}
          <Switch nativeID={`coupon-on-${c.code}`} value={c.active} onValueChange={(on) => save({ ...c, active: on })} />
          <Pressable nativeID={`coupon-remove-${c.code}`} onPress={() => showAlert(`${t("Remove")} ${c.code}?`, shop ? t("Buyers cannot use it any more.") : "It goes to the 🗑 Bin.", [{ text: t("Cancel"), style: "cancel" }, { text: t("Remove"), onPress: () => deleteCoupon(c.code, shopId).then(() => setList((l) => l.filter((x) => x.code !== c.code))).catch((e) => showAlert(t("Could not remove"), e.message)) }])}>
            <Text style={{ color: "#B3261E" }}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Text style={styles.sub}>{t("New coupon")}</Text>
      <View style={styles.row}>
        <TextInput nativeID="coupon-code" value={f.code} onChangeText={(v) => set("code")(v.toUpperCase())} placeholder={t("CODE e.g. FIRST50")} placeholderTextColor="#999" autoCapitalize="characters" style={[styles.input, { width: shop ? 200 : 150 }]} />
        {[["amount", "₹ off"], ["percent", "% off"]].map(([k, l]) => (
          <Pressable key={k} nativeID={`coupon-type-${k}`} onPress={() => set("type")(k)} style={[styles.chip, f.type === k && styles.chipOn]}>
            <Text style={[styles.chipText, f.type === k && { color: "#fff" }]}>{t(l)}</Text>
          </Pressable>
        ))}
        <TextInput nativeID="coupon-value" value={f.value} onChangeText={(v) => set("value")(v.replace(/\D/g, ""))} placeholder={f.type === "percent" ? "%" : "₹"} keyboardType="number-pad" placeholderTextColor="#999" style={[styles.input, { width: 70 }]} />
        {f.type === "percent" ? <TextInput nativeID="coupon-max" value={f.maxDiscount} onChangeText={(v) => set("maxDiscount")(v.replace(/\D/g, ""))} placeholder={t("Max ₹")} keyboardType="number-pad" placeholderTextColor="#999" style={[styles.input, { width: shop ? 130 : 80 }]} /> : null}
      </View>
      <View style={styles.row}>
        <TextInput nativeID="coupon-min" value={f.minOrder} onChangeText={(v) => set("minOrder")(v.replace(/\D/g, ""))} placeholder={t("Min order ₹")} keyboardType="number-pad" placeholderTextColor="#999" style={[styles.input, { width: shop ? 190 : 110 }]} />
        <Text style={styles.small}>{t("Valid till")}</Text>
        <DateField english={!shop} nativeID="coupon-till" value={f.validTill} onChange={set("validTill")} inputStyle={[styles.input, { width: 130, flex: 0 }]} />
        <View style={styles.pair}>
          <Switch nativeID="coupon-first" value={f.firstOrderOnly} onValueChange={set("firstOrderOnly")} />
          <Text style={styles.small}>{t("First order only")}</Text>
        </View>
        {shop ? (
          <View style={styles.pair}>
            <Switch nativeID="coupon-show" value={f.show} onValueChange={set("show")} />
            <Text style={styles.small}>{t("Show on my shop page")}</Text>
          </View>
        ) : null}
      </View>
      <Pressable nativeID="coupon-save" onPress={() => save()} disabled={busy} style={[styles.btn, busy && { opacity: 0.6 }]}>
        <Text style={styles.btnText}>＋ {t("Save coupon")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 8, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: "800", color: GREEN },
  sub: { fontWeight: "800", color: GREEN, marginTop: 6 },
  small: { color: "#666", fontSize: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  pair: { flexDirection: "row", alignItems: "center", gap: 8 },
  code: { fontWeight: "800", color: ACCENT, fontSize: 15, minWidth: 90 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: "#222" },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { color: GREEN, fontWeight: "700" },
  btn: { backgroundColor: ACCENT, borderRadius: 8, paddingVertical: 10, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
});
