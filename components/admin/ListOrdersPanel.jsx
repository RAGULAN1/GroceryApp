import { Image } from "expo-image";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { fetchListOrders, saveListCart } from "../../lib/listOrders";
import { matchList } from "../../lib/listMatch";
import { parsePrice } from "../../lib/price";
import { readPhotoText } from "../../lib/ocr";
import { pushListReady } from "../../lib/push";
import { FChip, FRow, FilterPanel } from "./AdminFilters";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const priceOf = (p) => parsePrice(p); // "Rs.90" -> 90

/** Catalogue product -> cart item (same shape the shop's cart uses). */
const cartItemOf = (p, qty = 1) => ({ id: p.id, name: p.name, nameTa: p.nameTa || "", price: `Rs.${p.price}`, mrp: p.mrp || "", unit: p.unit || "", category: p.category || "", emoji: p.emoji || "🛒", qty, ...(p.productId ? { productId: p.productId, variant: p.variant } : {}) });

/**
 * Admin -> 📝 Lists: customers' handwritten-list photos and voice notes (PLAN.md "Photo or voice order").
 * Read / listen, build the cart, send it - the customer checks it and places the order.
 */
export default function ListOrdersPanel({ products = [] }) {
  const [lists, setLists] = useState(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState("new");
  const [open, setOpen] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setLists(await fetchListOrders());
    } catch (e) {
      setError(e.message);
      setLists([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (lists === null) return <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />;
  const shown = lists.filter((l) => show === "all" || l.status === show);
  const count = (k) => lists.filter((l) => l.status === k).length;
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <Text style={styles.title}>📝 Photo / voice lists</Text>
        <Pressable onPress={load} style={styles.btn}>
          <Text style={styles.btnText}>↻ Refresh</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>Customers send a photo of their handwritten list or a voice note. Read / listen, add the items, and send the cart - they check it and place the order.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FilterPanel>
        <FRow label="Show:">
          {[
            ["new", `🆕 New (${count("new")})`],
            ["ready", `📤 Sent (${count("ready")})`],
            ["ordered", `✅ Ordered (${count("ordered")})`],
            ["all", `All (${lists.length})`],
          ].map(([k, l]) => (
            <FChip key={k} label={l} active={show === k} onPress={() => setShow(k)} />
          ))}
        </FRow>
      </FilterPanel>
      {shown.length === 0 ? <Text style={styles.muted}>No lists here.</Text> : null}
      {shown.map((l) => (
        <ListCard key={l.id} list={l} products={products} open={open === l.id} onToggle={() => setOpen(open === l.id ? "" : l.id)} onSaved={(nl) => setLists((x) => x.map((y) => (y.id === nl.id ? nl : y)))} />
      ))}
    </View>
  );
}

function ListCard({ list, products, open, onToggle, onSaved }) {
  const [cart, setCart] = useState(list.cart);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(false);
  // list text: what the customer typed / spoke, plus what "Read the photo" found - the owner can correct it
  const [text, setText] = useState(list.note || "");
  const [reading, setReading] = useState(null); // null | 0-100 while reading the photo
  const [missed, setMissed] = useState([]);
  const readPhoto = async () => {
    setReading(0);
    try {
      const got = await readPhotoText(list.photo, setReading);
      if (!got) showAlert("Nothing read", "Could not read words in this photo. Please type the list from the photo.");
      else setText((t) => (t ? `${t}\n${got}` : got));
    } catch (e) {
      showAlert("Could not read the photo", e.message || "Check the internet and try again.");
    } finally {
      setReading(null);
    }
  };
  const fillCart = () => {
    const { found, missed: miss } = matchList(text, products);
    setMissed(miss);
    if (!found.length) return showAlert("No products found", "Check the list text, or add the items with the search box.");
    setCart((c) => {
      let next = [...c];
      for (const f of found) next = next.some((i) => i.id === f.product.id) ? next.map((i) => (i.id === f.product.id ? { ...i, qty: i.qty + f.qty } : i)) : [...next, cartItemOf(f.product, f.qty)];
      return next;
    });
  };
  const sq = q.trim().toLowerCase();
  const found = sq ? products.filter((p) => !p.hidden && `${p.name} ${p.nameTa || ""}`.toLowerCase().includes(sq)).slice(0, 8) : [];
  const add = (p) => setCart((c) => (c.some((i) => i.id === p.id) ? c.map((i) => (i.id === p.id ? { ...i, qty: i.qty + 1 } : i)) : [...c, cartItemOf(p)]));
  const qty = (id, d) => setCart((c) => c.map((i) => (i.id === id ? { ...i, qty: Math.max(0, i.qty + d) } : i)).filter((i) => i.qty > 0));
  const total = cart.reduce((s, i) => s + priceOf(i.price) * i.qty, 0);
  const save = async (ready) => {
    if (ready && !cart.length) return showAlert("Empty cart", "Add the items from the list first.");
    setBusy(true);
    try {
      await saveListCart(list.path, cart, ready);
      if (ready) pushListReady(list.id);
      onSaved({ ...list, cart, status: ready ? "ready" : list.status });
      if (ready) showAlert("Sent ✓", `${list.name} can now check the cart and place the order.`);
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };
  const phone = String(list.phone || "").slice(-10);
  return (
    <View style={styles.card} nativeID={`list-${list.id}`}>
      <Pressable onPress={onToggle} style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>
            {list.name} · {list.phone}
          </Text>
          <Text style={styles.small}>
            {when(list.createdAt)} · {list.photo ? "📷 photo " : ""}
            {list.voice ? "🎤 voice " : ""}
            {list.note ? "✏️ typed" : ""}
          </Text>
        </View>
        <Text style={styles.status}>{list.status === "new" ? "🆕 New" : list.status === "ready" ? "📤 Sent" : "✅ Ordered"}</Text>
      </Pressable>
      {open ? (
        <View style={{ gap: 8 }}>
          {list.photo ? (
            <Pressable onPress={() => setBig(true)}>
              <Image source={{ uri: list.photo }} style={styles.photo} contentFit="contain" />
              <Text style={styles.small}>Tap the photo to make it bigger</Text>
            </Pressable>
          ) : null}
          {list.voice ? <audio src={list.voice} controls style={{ width: "100%" }} /> : null}
          {list.note ? <Text style={styles.note}>✏️ {list.note}</Text> : null}
          <Text style={styles.sub}>🪄 Make the cart from the list</Text>
          <TextInput
            nativeID={`list-text-${list.id}`}
            value={text}
            onChangeText={setText}
            multiline
            placeholder={"One item per line, e.g.\nToor dal 1 kg\nதுவரம் பருப்பு 1 கிலோ"}
            placeholderTextColor="#999"
            style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
          />
          <View style={styles.row}>
            {list.photo ? (
              <Pressable nativeID={`list-ocr-${list.id}`} onPress={readPhoto} disabled={reading !== null} style={styles.btn}>
                <Text style={styles.btnText}>{reading !== null ? `📖 Reading... ${reading}%` : "📖 Read the photo"}</Text>
              </Pressable>
            ) : null}
            <Pressable nativeID={`list-fill-${list.id}`} onPress={fillCart} disabled={!text.trim()} style={[styles.btn, !text.trim() && { opacity: 0.4 }]}>
              <Text style={styles.btnText}>🪄 Fill cart from text</Text>
            </Pressable>
          </View>
          {missed.length ? <Text style={styles.small}>Not found (add by search): {missed.join(" · ")}</Text> : null}
          <Text style={styles.small}>Reading handwriting is not perfect - always check the cart before sending.</Text>
          <View style={styles.row}>
            {phone ? (
              <Pressable onPress={() => Linking.openURL(`tel:${phone}`)} style={styles.btn}>
                <Text style={styles.btnText}>📞 Call</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.sub}>Cart</Text>
          <TextInput nativeID={`list-search-${list.id}`} value={q} onChangeText={setQ} placeholder="Search a product to add, e.g. ponni, toor" placeholderTextColor="#999" style={styles.input} />
          {found.map((p) => (
            <Pressable key={p.id} onPress={() => add(p)} style={styles.pick}>
              <Text style={styles.small}>
                ＋ {p.name} · {p.unit} · ₹{p.price}
              </Text>
            </Pressable>
          ))}
          {cart.map((i) => (
            <View key={i.id} style={styles.item}>
              <Text style={{ flex: 1 }}>
                {i.name} <Text style={styles.small}>({i.unit})</Text>
              </Text>
              <Pressable onPress={() => qty(i.id, -1)} style={styles.q}>
                <Text style={styles.qt}>−</Text>
              </Pressable>
              <Text style={{ minWidth: 20, textAlign: "center", fontWeight: "800" }}>{i.qty}</Text>
              <Pressable onPress={() => qty(i.id, 1)} style={styles.q}>
                <Text style={styles.qt}>+</Text>
              </Pressable>
              <Text style={{ width: 70, textAlign: "right" }}>₹{priceOf(i.price) * i.qty}</Text>
            </View>
          ))}
          <Text style={styles.total}>Total ₹{total}</Text>
          <View style={styles.row}>
            <Pressable onPress={() => save(false)} disabled={busy} style={styles.btn}>
              <Text style={styles.btnText}>💾 Save</Text>
            </Pressable>
            <Pressable nativeID={`list-send-${list.id}`} onPress={() => save(true)} disabled={busy} style={[styles.btn, styles.solid]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>📤 Send cart to customer</Text>}
            </Pressable>
          </View>
        </View>
      ) : null}
      <Modal visible={big} transparent onRequestClose={() => setBig(false)}>
        <Pressable style={styles.bigWrap} onPress={() => setBig(false)}>
          <Image source={{ uri: list.photo }} style={{ width: "96%", height: "90%" }} contentFit="contain" />
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 20, fontWeight: "800", color: GREEN },
  sub: { fontWeight: "800", color: GREEN, marginTop: 6 },
  help: { color: "#555", lineHeight: 19 },
  error: { color: "#B3261E" },
  muted: { color: "#777", textAlign: "center", marginVertical: 12 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 6 },
  name: { fontSize: 16, fontWeight: "800", color: GREEN },
  small: { color: "#777", fontSize: 12 },
  status: { fontWeight: "800", color: ACCENT },
  photo: { width: "100%", height: 320, backgroundColor: "#f5f5f5", borderRadius: 8 },
  note: { backgroundColor: "#FAFAF7", borderRadius: 8, padding: 10, color: "#333" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: "#222" },
  pick: { backgroundColor: "#F3F7F0", borderRadius: 6, padding: 7 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "#f3f3f3", paddingVertical: 4 },
  q: { width: 26, height: 26, borderRadius: 13, backgroundColor: GREEN, alignItems: "center", justifyContent: "center" },
  qt: { color: "#fff", fontWeight: "800" },
  total: { fontWeight: "800", fontSize: 16, color: GREEN, textAlign: "right" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  solid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnText: { color: GREEN, fontWeight: "700" },
  bigWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.9)", alignItems: "center", justifyContent: "center" },
});
