import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useCart } from "../../lib/CartContext";
import { useCatalog } from "../../lib/catalog";
import { useLang } from "../../lib/i18n";
import { fetchMonthlyList, isListDue, markOrderedThisMonth, saveMonthlyList, useMonthlyList } from "../../lib/monthlyList";
import { formatPrice, parsePrice } from "../../lib/price";
import { freshCartItems } from "../../lib/reorder";

/** Fill the cart with the monthly list at today's prices (shared by the card and the banner). */
function useOrderList() {
  const router = useRouter();
  const { t } = useLang();
  const catalog = useCatalog({ includeHidden: true });
  const { cartItems, replaceCart } = useCart();
  return (list, onDone) => {
    const go = async () => {
      const { items, missing } = await freshCartItems(list.items, catalog);
      if (!items.length) return showAlert(t("Not available"), t("These items are not available now."));
      replaceCart(items);
      markOrderedThisMonth(list).then(onDone).catch(() => {});
      if (missing.length) showAlert(t("Some items are not available"), `${t("Left out")}: ${missing.join(", ")}`);
      router.push("/cart");
    };
    if (cartItems.length)
      showAlert(t("Replace your cart?"), t("Your cart will be replaced with your monthly list."), [
        { text: t("Cancel"), style: "cancel" },
        { text: t("Replace"), onPress: go },
      ]);
    else go();
  };
}

/** My account -> 📝 My monthly list: edit quantities, reminder day, order in one tap. */
export function MyMonthlyList() {
  const { t, pName } = useLang();
  const [list, setList] = useMonthlyList();
  const [busy, setBusy] = useState(false);
  const orderList = useOrderList();
  if (!list) return null;
  const change = (id, d) => setList((l) => ({ ...l, items: l.items.map((i) => (i.id === id ? { ...i, qty: Math.max(0, i.qty + d) } : i)).filter((i) => i.qty > 0), dirty: true }));
  const save = async (next = list) => {
    setBusy(true);
    try {
      setList(await saveMonthlyList(next));
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };
  const total = list.items.reduce((s, i) => s + parsePrice(i.price) * i.qty, 0);
  return (
    <View style={styles.card} nativeID="my-monthly-list">
      <Text style={styles.title}>📝 {t("My monthly list")}</Text>
      {isListDue(list) ? <Text style={styles.due}>⏰ {t("It's time for your monthly list!")}</Text> : null}
      {list.items.map((i) => (
        <View key={i.id} style={styles.item}>
          <Text style={styles.itemName} numberOfLines={1}>
            {pName(i)} {i.unit ? <Text style={styles.small}>({i.unit})</Text> : null}
          </Text>
          <Pressable onPress={() => change(i.id, -1)} style={styles.q}>
            <Text style={styles.qt}>−</Text>
          </Pressable>
          <Text style={styles.qn}>{i.qty}</Text>
          <Pressable onPress={() => change(i.id, 1)} style={styles.q}>
            <Text style={styles.qt}>+</Text>
          </Pressable>
        </View>
      ))}
      <Text style={styles.small}>
        {t("About {total} at the last prices", { total: formatPrice(total) })}
      </Text>
      <Text style={styles.label}>{t("Remind me every month on day")}</Text>
      <View style={styles.days}>
        {Array.from({ length: 28 }, (_, k) => k + 1).map((d) => (
          <Pressable key={d} nativeID={`list-day-${d}`} onPress={() => save({ ...list, day: d })} style={[styles.day, list.day === d && styles.dayOn]}>
            <Text style={[styles.dayText, list.day === d && { color: "#fff" }]}>{d}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <Pressable nativeID="list-order" onPress={() => orderList(list, setList)} style={[styles.btn, styles.solid]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>🛒 {t("Order my list")}</Text>
        </Pressable>
        {list.dirty ? (
          <Pressable nativeID="list-save" onPress={() => save()} disabled={busy} style={styles.btn}>
            {busy ? <ActivityIndicator color={COLORS.green} /> : <Text style={styles.btnText}>💾 {t("Save changes")}</Text>}
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.small}>{t("Turn on notifications to get the reminder on your phone.")}</Text>
    </View>
  );
}

/** Home / account banner when the monthly list is due. */
export function MonthlyListBanner() {
  const { t } = useLang();
  const [list, setList] = useMonthlyList();
  const orderList = useOrderList();
  if (!isListDue(list)) return null;
  return (
    <Pressable nativeID="list-due-banner" onPress={() => orderList(list, setList)} style={styles.banner}>
      <Text style={styles.bannerText}>📝 {t("Your monthly list is due - tap to order it in one go")} →</Text>
    </Pressable>
  );
}

/** Cart -> "📝 Save as my monthly list". */
export function SaveAsMonthlyList({ items }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const old = await fetchMonthlyList();
      // keep the reminder day they chose before; a new list is reminded on today's date (max 28)
      await saveMonthlyList({ items, day: old?.day || Math.min(28, new Date().getDate()), lastOrdered: old?.lastOrdered || "" });
      showAlert(t("Saved"), t("This is now your monthly list. Find it in My account - order it again in one tap."));
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pressable nativeID="save-monthly-list" onPress={save} disabled={busy || !items.length} style={[styles.btn, { alignSelf: "stretch", alignItems: "center" }]}>
      {busy ? <ActivityIndicator color={COLORS.green} /> : <Text style={styles.btnText}>📝 {t("Save as my monthly list")}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16, gap: 6, marginBottom: 14 },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  due: { backgroundColor: "#FFF3CD", color: "#8A5A00", fontWeight: "800", borderRadius: 8, padding: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "#F0ECE2", paddingVertical: 4 },
  itemName: { flex: 1, color: COLORS.text },
  small: { color: COLORS.muted, fontSize: 12 },
  q: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  qt: { color: "#fff", fontWeight: "800", fontSize: 16, lineHeight: 18 },
  qn: { minWidth: 22, textAlign: "center", fontWeight: "800" },
  label: { fontWeight: "700", color: COLORS.text, marginTop: 6 },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  day: { width: 34, height: 30, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center" },
  dayOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  dayText: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  solid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnText: { color: COLORS.green, fontWeight: "800" },
  banner: { backgroundColor: "#FFF3CD", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#F0D78C" },
  bannerText: { color: "#8A5A00", fontWeight: "800" },
});
