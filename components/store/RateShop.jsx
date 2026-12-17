import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { BASE_URL, FIREBASE_API_KEY } from "../../lib/session";
import { rateShop, refreshShopRating } from "../../lib/shopRatings";
import Stars, { StarPicker } from "./Stars";

/** My orders: "⭐ Rate <shop>" for a delivered partner-shop order (one rating per order). */
export default function RateShop({ order, customerName }) {
  const { t } = useLang();
  const [mine, setMine] = useState(undefined); // undefined = checking, null = not rated, number = stars
  const [open, setOpen] = useState(false);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`${BASE_URL}/shopRatings/${order.id}?key=${FIREBASE_API_KEY}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setMine(d ? Number(d.fields?.stars?.integerValue) || 0 : null))
      .catch(() => alive && setMine(null));
    return () => {
      alive = false;
    };
  }, [order.id]);

  if (mine === undefined) return null;
  if (mine)
    return (
      <View style={styles.done}>
        <Text style={styles.doneText}>{t("You rated {shop}", { shop: order.shopName })}</Text>
        <Stars value={mine} size={14} />
      </View>
    );

  const submit = async () => {
    if (!stars) return setErr(t("Tap the stars to rate."));
    setBusy(true);
    setErr("");
    try {
      await rateShop({ orderId: order.id, shopId: order.shopId, stars, comment, name: customerName });
      refreshShopRating(order.shopId);
      setMine(stars);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <Pressable nativeID={`rate-${order.id}`} onPress={() => setOpen(true)} style={styles.btn}>
        <Text style={styles.btnText}>⭐ {t("Rate {shop}", { shop: order.shopName })}</Text>
      </Pressable>
    );
  return (
    <View style={styles.box} nativeID={`rate-box-${order.id}`}>
      <Text style={styles.q}>{t("How was {shop}?", { shop: order.shopName })}</Text>
      <StarPicker value={stars} onChange={setStars} />
      <TextInput value={comment} onChangeText={setComment} placeholder={t("A few words (optional)")} placeholderTextColor="#9AA096" style={styles.input} maxLength={300} />
      {err ? <Text style={styles.err}>{err}</Text> : null}
      <Pressable nativeID={`rate-send-${order.id}`} onPress={submit} disabled={busy} style={[styles.send, busy && { opacity: 0.6 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>{t("Send rating")}</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#E8A317", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginTop: 8 },
  btnText: { color: "#8A5A00", fontWeight: "700" },
  box: { backgroundColor: "#FFF8E6", borderRadius: 10, padding: 12, gap: 8, marginTop: 8 },
  q: { fontWeight: "800", color: COLORS.text },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#fff", color: COLORS.text },
  err: { color: COLORS.danger },
  send: { alignSelf: "flex-start", backgroundColor: COLORS.terracotta, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  sendText: { color: "#fff", fontWeight: "800" },
  done: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  doneText: { color: COLORS.muted },
});
