import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useCart } from "../../lib/CartContext";
import { useCatalog } from "../../lib/catalog";
import { useLang } from "../../lib/i18n";
import { markListOrdered, myListOrders } from "../../lib/listOrders";
import { formatPrice, parsePrice } from "../../lib/price";
import { freshCartItems } from "../../lib/reorder";

/** My orders: "📝 Your list is ready" (cart made by the shop from a photo / voice list) + link to send a list. */
export default function MyLists() {
  const router = useRouter();
  const { t } = useLang();
  const catalog = useCatalog({ includeHidden: true });
  const { cartItems, replaceCart } = useCart();
  const [lists, setLists] = useState([]);
  useEffect(() => {
    myListOrders().then(setLists).catch(() => {});
  }, []);
  const ready = lists.filter((l) => l.status === "ready");
  const waiting = lists.filter((l) => l.status === "new");
  const order = (l) => {
    const go = async () => {
      const { items, missing } = await freshCartItems(l.cart, catalog);
      if (!items.length) return showAlert(t("Not available"), t("These items are not available now."));
      replaceCart(items);
      markListOrdered(l.path);
      if (missing.length) showAlert(t("Some items are not available"), `${t("Left out")}: ${missing.join(", ")}`);
      router.push("/cart");
    };
    if (cartItems.length) showAlert(t("Replace your cart?"), t("Your cart will be replaced with the items of this order."), [{ text: t("Cancel"), style: "cancel" }, { text: t("Replace"), onPress: go }]);
    else go();
  };
  return (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {ready.map((l) => (
        <View key={l.id} style={styles.ready} nativeID={`list-ready-${l.id}`}>
          <Text style={styles.title}>📝 {t("Your list is ready!")}</Text>
          <Text style={styles.text}>
            {l.cart.map((i) => `${i.qty} × ${i.name}`).join(", ")}
          </Text>
          <Text style={styles.total}>≈ {formatPrice(l.cart.reduce((s, i) => s + parsePrice(i.price) * i.qty, 0))}</Text>
          <Pressable nativeID={`list-order-${l.id}`} onPress={() => order(l)} style={styles.btn}>
            <Text style={styles.btnText}>🛒 {t("Check and order")}</Text>
          </Pressable>
        </View>
      ))}
      {waiting.length ? <Text style={styles.wait}>⏳ {t("We are making the cart from your list ({n}). We will tell you when it is ready.", { n: waiting.length })}</Text> : null}
      <Pressable nativeID="go-send-list" onPress={() => router.push("/send-list")} style={styles.link}>
        <Text style={styles.linkText}>📷🎤 {t("Order by photo of your list or a voice note")} →</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  ready: { backgroundColor: "#E8F5E9", borderRadius: 14, borderWidth: 1, borderColor: "#A5D6A7", padding: 14, gap: 6 },
  title: { fontWeight: "800", fontSize: 16, color: "#1B5E20" },
  text: { color: COLORS.text, lineHeight: 20 },
  total: { fontWeight: "800", color: COLORS.text },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
  wait: { backgroundColor: "#FFF8E6", borderRadius: 10, padding: 10, color: "#8A5A00" },
  link: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 12, padding: 12, alignItems: "center", backgroundColor: COLORS.white },
  linkText: { color: COLORS.green, fontWeight: "800" },
});
