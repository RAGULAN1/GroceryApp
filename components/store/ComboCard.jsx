import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useCart } from "../../lib/CartContext";
import { useCatalog } from "../../lib/catalog";
import { priceCombo } from "../../lib/combos";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { productPath } from "../../lib/products";
import { useToast } from "../../lib/toast";
import { ComboPicture } from "./ComboPackImage";
import { useRequireLogin } from "./LoginGate";
import QtyStepper from "./QtyStepper";

const MIN_ITEMS = 2;

/** Same items in a different order count as the same combo. */
const itemsKey = (items) =>
  items
    .map((i) => `${i.productId}x${i.qty}`)
    .sort()
    .join(",");

/**
 * Combo offer card: photos, item list, total, discount, combo price and "Add combo to cart".
 * If the admin allows it (combo.customizable), the customer can tap "Customise" to add/remove
 * products and change quantities - the total and discount update straight away.
 */
export default function ComboCard({ combo, compact }) {
  const router = useRouter();
  const allProducts = useCatalog({ includeHidden: true });
  const shopProducts = useCatalog();
  const { addToCart, updateQty, getQty } = useCart();
  const { showToast } = useToast();
  const { t, lang, pName } = useLang();
  const requireLogin = useRequireLogin();

  const canCustomize = combo.customizable !== false;
  const [items, setItems] = useState(null); // null = the admin's original combo
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");

  const current = items || combo.items;
  const changed = items !== null && itemsKey(items) !== itemsKey(combo.items);
  const pr = priceCombo({ ...combo, items: current }, allProducts);
  const cartId = changed ? `combo_${combo.id}_${itemsKey(current).replace(/[^\w]/g, "_")}` : `combo_${combo.id}`;
  const inCart = getQty(cartId);
  const name = lang === "ta" && combo.nameTa ? combo.nameTa : combo.name;
  const itemCount = pr.lines.reduce((s, l) => s + l.qty, 0);
  const tooFew = pr.lines.length < MIN_ITEMS;

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return shopProducts
      .filter((p) => (p.stock ?? 1) > 0 && (p.name.toLowerCase().includes(q) || (p.nameTa || "").includes(search.trim())))
      .slice(0, 6);
  }, [shopProducts, search]);

  const setQty = (productId, qty) => {
    const base = current;
    setItems(qty <= 0 ? base.filter((i) => i.productId !== productId) : base.map((i) => (i.productId === productId ? { ...i, qty } : i)));
  };
  const addItem = (p) => {
    const base = current;
    const has = base.find((i) => i.productId === p.id);
    setItems(has ? base.map((i) => (i.productId === p.id ? { ...i, qty: i.qty + 1 } : i)) : [...base, { productId: p.id, qty: 1 }]);
    setSearch("");
  };

  const add = () => {
    const suffix = changed ? " (customised)" : "";
    const added = addToCart(
      {
        id: cartId,
        name: `Combo: ${combo.name}${suffix}`,
        nameTa: combo.nameTa ? `காம்போ: ${combo.nameTa}${changed ? " (மாற்றியது)" : ""}` : "",
        price: "Rs." + pr.price,
        mrp: String(pr.total),
        unit: t("{n} items", { n: itemCount }),
        category: "Combo",
        emoji: combo.emoji || "🎁",
        comboItems: pr.lines.map((l) => ({ productId: l.product.id, name: l.product.name, unit: l.product.unit, qty: l.qty, price: l.product.price })),
      },
      1,
    );
    setEditing(false);
    if (added === false) return; // cart has another shop's items - asked first
    showToast(t("{name} added to cart", { name }), { actionLabel: t("View cart"), onAction: () => router.push("/cart") });
  };

  const discountLabel =
    pr.discountPercent != null ? `${t("Combo discount")} (${pr.discountPercent}%)` : t("Combo discount");
  const showAll = editing || !compact;

  return (
    <View style={[styles.card, !pr.available && !editing && styles.cardOff]}>
      <View style={styles.top}>
        <ComboPicture
          combo={combo}
          lines={pr.lines}
          emoji={combo.emoji || "🎁"}
          height={compact ? 210 : 250}
          headline={pr.savePercent > 0 ? t("SAVE\n{pct}%", { pct: pr.savePercent }) : t("COMBO\nPACK")}
          title={name}
          tag={t("ON COMBOS")}
        />
        {changed ? (
          <View style={styles.myTag}>
            <Text style={styles.myTagText}>✏️ {t("Customised")}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={styles.kicker}>
          {combo.emoji || "🎁"} {t("Combo offer")}
        </Text>
        <Text style={styles.name}>{name}</Text>
        {combo.description && !compact ? <Text style={styles.desc}>{combo.description}</Text> : null}

        <View style={styles.items}>
          {(showAll ? pr.lines : pr.lines.slice(0, 4)).map((l) => {
            const off = l.product.hidden || (l.product.stock ?? 1) <= 0;
            return (
              <View key={l.product.id} style={styles.itemRow}>
                <Pressable onPress={() => router.push(productPath(l.product))} style={{ flex: 1 }}>
                  <Text style={[styles.itemName, off && styles.itemOff]} numberOfLines={editing ? 2 : 1}>
                    {editing ? "" : `${l.qty} × `}
                    {pName(l.product)}
                    {editing ? <Text style={styles.itemUnit}>{`  ${l.product.unit || ""}`}</Text> : null}
                    {off ? <Text style={styles.offNote}>{`  ${t("Out of stock")}`}</Text> : null}
                  </Text>
                </Pressable>
                {editing ? (
                  <>
                    <QtyStepper qty={l.qty} onIncrease={() => setQty(l.product.id, l.qty + 1)} onDecrease={() => setQty(l.product.id, l.qty - 1)} />
                    <Pressable onPress={() => setQty(l.product.id, 0)} hitSlop={6} style={styles.removeBtn} accessibilityLabel={t("Remove")}>
                      <Text style={styles.removeText}>✕</Text>
                    </Pressable>
                  </>
                ) : null}
                <Text style={styles.itemPrice}>{formatPrice(l.lineTotal)}</Text>
              </View>
            );
          })}
          {!showAll && pr.lines.length > 4 ? <Text style={styles.more}>{t("+ {n} more items", { n: pr.lines.length - 4 })}</Text> : null}

          {editing ? (
            <View style={styles.addBox}>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t("🔍 Add a product to your combo")}
                placeholderTextColor={COLORS.muted}
                style={styles.search}
              />
              {results.map((p) => (
                <Pressable key={p.id} onPress={() => addItem(p)} style={({ hovered }) => [styles.resultRow, hovered && { backgroundColor: COLORS.cream }]}>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {p.emoji} {pName(p)} <Text style={styles.itemUnit}>{p.unit}</Text>
                  </Text>
                  <Text style={styles.resultAdd}>+ {formatPrice(p.price)}</Text>
                </Pressable>
              ))}
              {search.trim() && results.length === 0 ? <Text style={styles.more}>{t("No products found")}</Text> : null}
            </View>
          ) : null}
        </View>

        {canCustomize ? (
          <View style={styles.custRow}>
            <Pressable onPress={() => setEditing(!editing)} style={({ hovered }) => [styles.custBtn, editing && styles.custBtnOn, hovered && { opacity: 0.9 }]}>
              <Text style={[styles.custText, editing && { color: "#fff" }]}>{editing ? `✓ ${t("Done")}` : `✏️ ${t("Customise this combo")}`}</Text>
            </Pressable>
            {changed ? (
              <Pressable onPress={() => setItems(null)} hitSlop={6}>
                <Text style={styles.resetText}>↺ {t("Reset")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.sum}>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>
              {t("Total of items")} ({itemCount})
            </Text>
            <Text style={pr.discountAmount > 0 ? styles.strike : styles.sumLabel}>{formatPrice(pr.total)}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text style={styles.sumLabel}>{discountLabel}</Text>
            <Text style={styles.discount}>− {formatPrice(pr.discountAmount)}</Text>
          </View>
          <View style={[styles.sumRow, styles.finalRow]}>
            <Text style={styles.finalLabel}>{t("Combo price")}</Text>
            <Text style={styles.finalPrice}>{formatPrice(pr.price)}</Text>
          </View>
          {pr.next ? (
            <Text style={styles.nextTip}>
              💡 {t("Add {amount} more to get {pct}% off", { amount: formatPrice(pr.next.need), pct: pr.next.percent })}
            </Text>
          ) : null}
          {combo.discountType === "slabs" && (combo.slabs || []).length > 0 ? (
            <View style={styles.slabs}>
              {combo.slabs.map((sl) => {
                const on = pr.discountPercent === sl.percent && pr.total >= sl.min;
                return (
                  <View key={sl.min} style={[styles.slab, on && styles.slabOn]}>
                    <Text style={[styles.slabText, on && { color: "#fff" }]}>
                      {formatPrice(sl.min)}+ → {sl.percent}%
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>

        {tooFew ? (
          <Text style={styles.unavailable}>{t("Choose at least {n} products for a combo.", { n: MIN_ITEMS })}</Text>
        ) : !pr.available ? (
          <Text style={styles.unavailable}>
            {canCustomize ? t("Some items are out of stock - remove them to buy this combo.") : t("Some items are out of stock - combo not available right now.")}
          </Text>
        ) : inCart > 0 ? (
          <QtyStepper qty={inCart} onIncrease={() => updateQty(cartId, 1)} onDecrease={() => updateQty(cartId, -1)} />
        ) : (
          <Pressable onPress={() => requireLogin(add)} style={({ hovered }) => [styles.addBtn, hovered && { opacity: 0.92 }]}>
            <Text style={styles.addText}>
              {t("Add combo to cart")} · {formatPrice(pr.price)}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, overflow: "hidden", flex: 1, minWidth: 280 },
  cardOff: { opacity: 0.6 },
  top: { position: "relative" },
  myTag: { position: "absolute", top: 12, right: 12, backgroundColor: COLORS.white, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  myTagText: { color: COLORS.text, fontWeight: "800", fontSize: 12 },
  body: { padding: 16, gap: 8 },
  kicker: { fontSize: 11, fontWeight: "900", color: COLORS.terracotta, textTransform: "uppercase", letterSpacing: 1 },
  name: { fontSize: 20, fontWeight: "900", color: COLORS.text },
  desc: { fontSize: 13, color: COLORS.muted, lineHeight: 19 },
  items: { backgroundColor: COLORS.cream, borderRadius: 12, padding: 10, gap: 6 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  itemName: { fontSize: 13, color: COLORS.text },
  itemOff: { color: COLORS.muted, textDecorationLine: "line-through" },
  offNote: { color: COLORS.danger, fontSize: 11, fontWeight: "800", textDecorationLine: "none" },
  itemUnit: { fontSize: 11, color: COLORS.muted },
  itemPrice: { fontSize: 13, color: COLORS.muted, minWidth: 54, textAlign: "right" },
  removeBtn: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#F8D7DA", alignItems: "center", justifyContent: "center" },
  removeText: { color: "#721C24", fontWeight: "900", fontSize: 12 },
  more: { fontSize: 12, color: COLORS.muted, fontStyle: "italic" },
  addBox: { marginTop: 6, gap: 2 },
  search: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: COLORS.text },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8 },
  resultName: { flex: 1, fontSize: 13, color: COLORS.text },
  resultAdd: { fontSize: 13, fontWeight: "900", color: COLORS.terracotta },
  custRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  custBtn: { borderWidth: 1.5, borderColor: COLORS.text, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  custBtnOn: { backgroundColor: COLORS.text },
  custText: { fontWeight: "800", color: COLORS.text, fontSize: 13 },
  resetText: { color: COLORS.terracotta, fontWeight: "800", fontSize: 13 },
  sum: { gap: 4 },
  sumRow: { flexDirection: "row", justifyContent: "space-between" },
  sumLabel: { fontSize: 13, color: COLORS.muted },
  strike: { fontSize: 13, color: COLORS.muted, textDecorationLine: "line-through" },
  discount: { fontSize: 13, color: COLORS.terracotta, fontWeight: "800" },
  finalRow: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 6, marginTop: 2 },
  finalLabel: { fontSize: 16, fontWeight: "900", color: COLORS.text },
  finalPrice: { fontSize: 22, fontWeight: "900", color: COLORS.text },
  nextTip: { fontSize: 13, color: COLORS.text, backgroundColor: "#FFF3CD", borderRadius: 8, padding: 8, fontWeight: "700" },
  slabs: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  slab: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  slabOn: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  slabText: { fontSize: 11, fontWeight: "800", color: COLORS.muted },
  unavailable: { fontSize: 13, color: COLORS.danger, fontWeight: "700" },
  addBtn: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  addText: { color: "#fff", fontWeight: "900", fontSize: 15 },
});
