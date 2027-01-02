import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { COLORS, SITE_URL } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { comboOf } from "../../lib/comboLines";
import { gstModeOf } from "../../lib/gstMode";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { deleteShopCombo, fetchShopCombos, saveShopCombo } from "../../lib/shopCombos";
import { fetchListings } from "../../lib/shops";
import QtyStepper from "../store/QtyStepper";

const EMPTY = { name: "", nameTa: "", items: [], price: "", active: true };

/** Shop screen -> 🎁 Combos (shop admin only): the shop's own products sold together at one price. */
export default function CombosTab({ shop }) {
  const { t, tIn, pName } = useLang();
  const [list, setList] = useState(null);
  const [listings, setListings] = useState([]);
  const [f, setF] = useState(EMPTY);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const say = (title, e) => showAlert(t(title), e.text ? t(e.text) : e.message);

  useEffect(() => {
    Promise.all([fetchShopCombos(shop.id), fetchListings(shop.id, { signedIn: true })]).then(
      ([c, l]) => {
        setListings(l);
        setList(c);
      },
      (e) => {
        setList([]);
        showAlert("", e.message);
      },
    );
  }, [shop.id]);
  if (!list) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;

  const save = async (c) => {
    setBusy(true);
    try {
      const saved = await saveShopCombo(shop.id, c);
      setList((l) => [...l.filter((x) => x.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
      if (c === f) setF(EMPTY);
    } catch (e) {
      say("Could not save", e);
    } finally {
      setBusy(false);
    }
  };
  const remove = (c) =>
    showAlert(`${t("Remove")} ${c.name}?`, t("Buyers cannot use it any more."), [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Remove"), onPress: () => deleteShopCombo(shop.id, c).then(() => setList((l) => l.filter((x) => x.id !== c.id)), (e) => say("Could not remove", e)) },
    ]);
  const share = (c, view) => {
    const text = (to) => [`*${(to === "ta" && c.nameTa) || c.name}* - ${formatPrice(view.price)}`, ...view.lines.map((l) => `• ${l.qty} × ${(to === "ta" && l.listing.nameTa) || l.listing.name}`), ...(view.save > 0 ? [tIn(to, "You save {a}", { a: formatPrice(view.save) })] : [])].join("\n");
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`🎁 ${shop.shopName}\n\n${text("ta")}\n\n${text("en")}\n\n${SITE_URL}/shop?id=${shop.id}`)}`);
  };
  const setQty = (id, qty) => setF((x) => ({ ...x, items: qty > 0 ? (x.items.some((i) => i.id === id) ? x.items.map((i) => (i.id === id ? { id, qty } : i)) : [...x.items, { id, qty }]) : x.items.filter((i) => i.id !== id) }));

  const view = comboOf(f, listings);
  const word = q.trim().toLowerCase();
  const found = word ? listings.filter((l) => l.active !== false && !f.items.some((i) => i.id === l.id) && `${l.name} ${l.nameTa || ""}`.toLowerCase().includes(word)).slice(0, 6) : [];
  const mixedGst = gstModeOf(shop) === "regular" && new Set(view.lines.map((l) => l.listing.gstRate || "")).size > 1;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card} nativeID="combos-panel">
        <Text style={styles.title}>🎁 {t("Combos")}</Text>
        <Text style={styles.small}>{t("Sell your own products together at one price. Buyers see combos on your own shop page, not in Kadai Veedhi - All shops. Your shop gives the discount.")}</Text>
        {!list.length ? <Text style={styles.small} nativeID="combos-none">{t("No combos yet.")}</Text> : null}
        {list.map((c) => {
          const s = comboOf(c, listings);
          return (
            <View key={c.id} style={styles.item} nativeID={`shop-${c.id}`}>
              <View style={styles.row}>
                <Text style={[styles.name, { flex: 1 }, !c.active && { opacity: 0.5 }]}>{pName(c)}</Text>
                <Text style={styles.price}>{formatPrice(s.price)}</Text>
                <Switch nativeID={`combo-on-${c.id}`} value={c.active} disabled={busy} onValueChange={(on) => save({ ...c, active: on })} />
              </View>
              <Text style={styles.small}>{s.lines.map((l) => `${l.qty} × ${pName(l.listing)}`).join(", ")}</Text>
              {c.active && !s.ok ? <Text style={styles.warn} nativeID={`combo-off-${c.id}`}>⚠️ {t("Buyers cannot buy this combo now: a product in it is off or out of stock.")}</Text> : null}
              {s.ok && !s.save ? <Text style={styles.warn}>⚠️ {t("The combo price is not lower than buying one by one ({a}).", { a: formatPrice(s.total) })}</Text> : null}
              <View style={styles.row}>
                {c.active && s.ok ? (
                  <Pressable nativeID={`combo-share-${c.id}`} onPress={() => share(c, s)} style={styles.chip}>
                    <Text style={styles.chipText}>💬 {t("Share")}</Text>
                  </Pressable>
                ) : null}
                <Pressable nativeID={`combo-edit-${c.id}`} onPress={() => setF({ ...c, price: String(c.price) })} style={styles.chip}>
                  <Text style={styles.chipText}>✏️ {t("Edit")}</Text>
                </Pressable>
                <Pressable nativeID={`combo-remove-${c.id}`} onPress={() => remove(c)} style={styles.chip}>
                  <Text style={[styles.chipText, { color: COLORS.danger }]}>✕ {t("Remove")}</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.card} nativeID="combo-form">
        <Text style={styles.title}>{f.id ? t("Change combo") : t("New combo")}</Text>
        <TextInput nativeID="combo-name" value={f.name} onChangeText={(name) => setF((x) => ({ ...x, name }))} placeholder={t("Combo name, e.g. Pongal pack")} placeholderTextColor="#999" maxLength={60} style={styles.input} />
        <TextInput nativeID="combo-name-ta" value={f.nameTa} onChangeText={(nameTa) => setF((x) => ({ ...x, nameTa }))} placeholder={t("Name in Tamil (if you want)")} placeholderTextColor="#999" maxLength={60} style={styles.input} />
        <TextInput nativeID="combo-search" value={q} onChangeText={setQ} placeholder={t("Search your products to add")} placeholderTextColor="#999" style={styles.input} />
        {found.map((l) => (
          <Pressable key={l.id} nativeID={`combo-add-${l.id}`} onPress={() => { setQty(l.id, 1); setQ(""); }} style={styles.row}>
            <Text style={{ flex: 1, color: COLORS.text }}>{pName(l)} {l.unit ? `(${l.unit})` : ""}</Text>
            <Text style={styles.chipText}>＋ {formatPrice(l.price)}</Text>
          </Pressable>
        ))}
        {f.items.map((i) => {
          const l = listings.find((x) => x.id === i.id);
          return (
            <View key={i.id} style={styles.row} nativeID={`combo-line-${i.id}`}>
              <Text style={{ flex: 1, color: COLORS.text }}>{l ? `${pName(l)}${l.unit ? ` (${l.unit})` : ""}` : t("This product was removed from your list")}</Text>
              <QtyStepper qty={i.qty} onIncrease={() => setQty(i.id, Math.min(50, i.qty + 1))} onDecrease={() => setQty(i.id, i.qty - 1)} />
              <Pressable onPress={() => setQty(i.id, 0)} hitSlop={8} accessibilityLabel={t("Remove")}>
                <Text style={{ color: COLORS.danger, fontWeight: "800" }}>✕</Text>
              </Pressable>
            </View>
          );
        })}
        {f.items.length ? <Text style={styles.name} nativeID="combo-total">{t("One by one: {a}", { a: formatPrice(view.total) })}</Text> : null}
        <View style={styles.row}>
          <TextInput nativeID="combo-price" value={f.price} onChangeText={(p) => setF((x) => ({ ...x, price: p.replace(/[^\d.]/g, "") }))} placeholder={t("Combo price ₹")} keyboardType="decimal-pad" placeholderTextColor="#999" style={[styles.input, { width: 170 }]} />
          {view.price > 0 && f.items.length ? <Text style={view.save > 0 ? styles.save : styles.warn} nativeID="combo-save-line">{view.save > 0 ? t("Buyer saves {a}", { a: formatPrice(view.save) }) : t("The combo price is not lower than buying one by one ({a}).", { a: formatPrice(view.total) })}</Text> : null}
        </View>
        {mixedGst ? <Text style={styles.warn} nativeID="combo-gst-note">⚠️ {t("These products have different GST rates. The bill shows each product with its own rate. Please ask the free GST helpline 1800-103-4786 before you sell this combo.")}</Text> : null}
        <Pressable nativeID="combo-save" onPress={() => save(f)} disabled={busy} style={[styles.btn, busy && { opacity: 0.6 }]}>
          <Text style={styles.btnText}>{t("Save combo")}</Text>
        </Pressable>
        {f.id ? (
          <Pressable nativeID="combo-cancel" onPress={() => setF(EMPTY)} style={styles.chip}>
            <Text style={styles.chipText}>{t("Cancel")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border, gap: 10 },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.green },
  small: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  item: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, gap: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  name: { color: COLORS.text, fontWeight: "800", fontSize: 15 },
  price: { color: COLORS.terracotta, fontWeight: "800", fontSize: 16 },
  save: { color: "#1B5E20", fontWeight: "800" },
  warn: { color: "#8A5A00", fontSize: 12, fontWeight: "700", flexShrink: 1 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, color: COLORS.text, fontSize: 15 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, alignSelf: "flex-start" },
  chipText: { color: COLORS.green, fontWeight: "700" },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 8, paddingVertical: 12, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
});
