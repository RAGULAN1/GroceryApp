import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useCart } from "../../lib/CartContext";
import { comboOf } from "../../lib/comboLines";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { comboToProduct } from "../../lib/shopCombos";
import { useToast } from "../../lib/toast";
import { useRequireLogin } from "./LoginGate";
import QtyStepper from "./QtyStepper";

/** A partner shop's combos on its own page (/shop?id=). Only combos that can be bought now. */
export default function ShopCombos({ shop, combos, listings }) {
  const router = useRouter();
  const { t, pName } = useLang();
  const { addToCart, updateQty, getQty } = useCart();
  const { showToast } = useToast();
  const requireLogin = useRequireLogin();
  const shown = combos.map((c) => ({ c, view: comboOf(c, listings) })).filter((x) => x.view.ok);
  if (!shown.length) return null;
  const add = (c, view) => {
    if (addToCart(comboToProduct(c, view, shop), 1) === false) return; // another shop's cart: asked first
    showToast(t("{name} added to cart", { name: pName(c) }), { actionLabel: t("View cart"), onAction: () => router.push("/cart") });
  };
  return (
    <View style={{ gap: 10 }} nativeID="shop-combos">
      <Text style={styles.head}>🎁 {t("Combos of this shop")}</Text>
      <View style={styles.grid}>
        {shown.map(({ c, view }) => {
          const qty = getQty(`${shop.id}~${c.id}`);
          return (
            <View key={c.id} style={styles.card} nativeID={`buy-${c.id}`}>
              <Text style={styles.name}>{pName(c)}</Text>
              {view.lines.map((l) => (
                <View key={l.listing.id} style={styles.row}>
                  <Text style={styles.line}>{l.qty} × {pName(l.listing)}{l.listing.unit ? ` (${l.listing.unit})` : ""}</Text>
                  <Text style={styles.line}>{formatPrice(l.listing.price * l.qty)}</Text>
                </View>
              ))}
              <View style={[styles.row, styles.sum]}>
                <Text style={styles.price}>{formatPrice(view.price)}{view.save > 0 ? <Text style={styles.was}>  {formatPrice(view.total)}</Text> : null}</Text>
                {view.save > 0 ? <Text style={styles.save}>{t("You save {a}", { a: formatPrice(view.save) })}</Text> : null}
              </View>
              {qty > 0 ? (
                <QtyStepper qty={qty} onIncrease={() => qty < view.max && updateQty(`${shop.id}~${c.id}`, 1)} onDecrease={() => updateQty(`${shop.id}~${c.id}`, -1)} />
              ) : (
                <Pressable nativeID={`add-${c.id}`} onPress={() => requireLogin(() => add(c, view))} style={styles.btn}>
                  <Text style={styles.btnText}>{t("Add combo to cart")}</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { color: COLORS.text, fontWeight: "800", fontSize: 18 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { flexGrow: 1, flexBasis: 280, maxWidth: 460, backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 6 },
  name: { color: COLORS.text, fontWeight: "800", fontSize: 16 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 },
  line: { color: COLORS.muted, flexShrink: 1, lineHeight: 20 },
  sum: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 },
  price: { color: COLORS.terracotta, fontWeight: "800", fontSize: 20 },
  was: { color: COLORS.muted, fontWeight: "400", fontSize: 14, textDecorationLine: "line-through" },
  save: { color: "#1B5E20", fontWeight: "800" },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
});
