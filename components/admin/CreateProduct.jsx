import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import SelectBox from "../store/SelectBox";
import { withTa } from "./MasterPanel";
import { showAlert } from "../../lib/alert";
import { entriesOf, forType, loadMasters } from "../../lib/masters";
import { ruleType } from "../../lib/types";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "../../lib/session";

// Admin -> Products -> "+ Create new product".
// Pick Category -> Type -> Product -> Brand from the Master lists, tick one or more
// quantities, type each price, then Add. Name = "Brand + Product" (e.g. "Sakthi Chicken 65 Masala");
// the quantity is the pack size (several quantities = pack sizes the customer picks from).
const NO_BRAND = "No brand (loose)";
const num = (v) => String(v || "").replace(/[^\d.]/g, "");

export default function CreateProduct({ products = [], startCategory = "", onAdded, onClose }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [catId, setCatId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [prodId, setProdId] = useState("");
  const [brand, setBrand] = useState("");
  const [picked, setPicked] = useState({}); // size id -> { price, mrp }
  const [stock, setStock] = useState("100");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  useEffect(() => {
    loadMasters()
      .then((all) => {
        setList(all);
        const start = entriesOf(all, "category").find((c) => c.name === startCategory);
        if (start) setCatId(start.id);
      })
      .catch((e) => {
        setError(e.message);
        setList([]);
      });
  }, [startCategory]);

  const all = useMemo(() => list || [], [list]);
  const cats = entriesOf(all, "category").filter((e) => forType(e)); // Kadai Veedhi's own products are grocery
  const types = catId ? entriesOf(all, "type", catId) : [];
  const names = typeId ? entriesOf(all, "product", typeId) : [];
  const brands = entriesOf(all, "brand").filter((e) => forType(e));
  const sizes = catId ? entriesOf(all, "size", catId) : [];
  const cat = cats.find((c) => c.id === catId);
  const type = types.find((t) => t.id === typeId);
  const prod = names.find((p) => p.id === prodId);
  const brandRow = brands.find((b) => b.name === brand);

  const catLabel = (c) => `${c.emoji || "📂"} ${withTa(c)}`;
  const catOptions = cats.map(catLabel);
  const chosen = sizes.filter((s) => picked[s.id]); // in the Master order
  const name = prod ? [brandRow?.name, prod.name].filter(Boolean).join(" ") : "";
  const nameTa = prod ? [brandRow ? brandRow.nameTa || brandRow.name : "", prod.nameTa].filter(Boolean).join(" ") : "";
  const twin = name && products.find((p) => String(p.name || "").trim().toLowerCase() === name.toLowerCase());

  const toggleSize = (s) =>
    setPicked((p) => {
      const n = { ...p };
      if (n[s.id]) delete n[s.id];
      else n[s.id] = { price: "", mrp: "" };
      return n;
    });
  const setSize = (id, k, v) => setPicked((p) => ({ ...p, [id]: { ...p[id], [k]: num(v) } }));

  const add = async () => {
    if (!cat || !type || !prod) return showAlert("Choose first", "Choose the category, type and product.");
    if (!brand) return showAlert("Choose brand", `Choose a brand, or "${NO_BRAND}".`);
    if (!chosen.length) return showAlert("Choose quantity", "Tick at least one quantity.");
    const noPrice = chosen.find((s) => !(parseFloat(picked[s.id].price) > 0));
    if (noPrice) return showAlert("Price needed", `Type the price for ${noPrice.name}.`);
    if (twin) return showAlert("Already there", `"${twin.name}" is already a product. Change its price in Products or Prices.`);
    const base = chosen[0];
    const variants = chosen.map((s) => ({ label: s.name, price: picked[s.id].price, mrp: parseFloat(picked[s.id].mrp) > parseFloat(picked[s.id].price) ? picked[s.id].mrp : "" }));
    // Website type page: the name rules in lib/types.js, else this product name (all brands together)
    const webType = ruleType(name, cat.name) ? null : { name: prod.name, ta: prod.nameTa };
    const fields = {
      name: { stringValue: name },
      nameTa: { stringValue: nameTa },
      price: { stringValue: variants[0].price },
      unit: { stringValue: `per ${base.name}` },
      category: { stringValue: cat.name },
      emoji: { stringValue: cat.emoji || "🛒" },
      stock: { integerValue: String(Math.max(0, parseInt(stock, 10) || 0)) },
      group: { stringValue: type.name },
      masterProductId: { stringValue: prod.id },
      ...(variants[0].mrp ? { mrp: { stringValue: variants[0].mrp } } : {}),
      ...(brandRow ? { brand: { stringValue: brandRow.name } } : {}),
      ...(webType ? { type: { stringValue: webType.name }, typeTa: { stringValue: webType.ta || "" } } : {}),
      ...(variants.length > 1 ? { variants: { stringValue: JSON.stringify(variants) } } : {}),
    };
    setBusy(true);
    try {
      const res = await authFetch(`${BASE_URL}/adminProducts?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      if (!res.ok) throw new Error(res.status === 403 ? "You do not have permission to add products." : `Could not add (${res.status}).`);
      setDone(`✅ Added "${name}" (${variants.map((v) => `${v.label} ₹${v.price}`).join(", ")}). Choose another brand to add the next one.`);
      setBrand("");
      setPicked({});
      onAdded?.();
    } catch (e) {
      showAlert("Not added", e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!list) return <ActivityIndicator style={{ marginTop: 30 }} color="#1A2E1A" />;

  return (
    <View style={styles.wrap} nativeID="create-product">
      <Pressable nativeID="cp-back" onPress={onClose} style={styles.back}>
        <Text style={styles.backText}>← Back to products</Text>
      </Pressable>
      <Text style={styles.h1}>➕ Create new product</Text>
      <Text style={styles.muted}>Pick from the Master lists. Missing something? Add it in 🗂️ Master.</Text>
      {error ? <Text style={styles.bad}>⚠️ {error}</Text> : null}
      {!cats.length ? <Text style={styles.bad}>The Master list is empty. Open 🗂️ Master and load the starter list first.</Text> : null}

      <View style={styles.card}>
        <Text style={styles.label}>1. Category</Text>
        <SelectBox
          nativeID="cp-category"
          title="Category"
          value={cat ? catLabel(cat) : ""}
          options={catOptions}
          placeholder="Choose a category"
          onChange={(v) => {
            setCatId(cats[catOptions.indexOf(v)]?.id || "");
            setTypeId("");
            setProdId("");
            setPicked({});
            setDone("");
          }}
        />

        <Text style={styles.label}>2. Type</Text>
        <SelectBox
          nativeID="cp-type"
          title="Type"
          value={withTa(type)}
          options={types.map(withTa)}
          placeholder={!cat ? "Choose the category first" : types.length ? "Choose a type" : "No types - add them in Master"}
          disabled={!types.length}
          onChange={(v) => {
            setTypeId(types.find((t) => withTa(t) === v)?.id || "");
            setProdId("");
            setDone("");
          }}
        />

        <Text style={styles.label}>3. Product</Text>
        <SelectBox
          nativeID="cp-product"
          title="Product"
          value={withTa(prod)}
          options={names.map(withTa)}
          placeholder={!type ? "Choose the type first" : names.length ? "Choose a product" : "No products - add them in Master"}
          disabled={!names.length}
          onChange={(v) => {
            setProdId(names.find((p) => withTa(p) === v)?.id || "");
            setDone("");
          }}
        />

        <Text style={styles.label}>4. Brand</Text>
        <SelectBox
          nativeID="cp-brand"
          title="Brand"
          value={brandRow ? withTa(brandRow) : brand}
          options={[NO_BRAND, ...brands.map(withTa)]}
          placeholder="Choose a brand"
          onChange={(v) => {
            setBrand(brands.find((b) => withTa(b) === v)?.name || v);
            setDone("");
          }}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>5. Quantity and price (tick one or more)</Text>
        {!cat ? (
          <Text style={styles.muted}>Choose the category first.</Text>
        ) : !sizes.length ? (
          <Text style={styles.muted}>No quantities for {cat.name} - add them in Master → Quantities.</Text>
        ) : (
          <View style={styles.chips}>
            {sizes.map((s, i) => (
              <Pressable key={s.id} nativeID={`cp-size-${i}`} onPress={() => toggleSize(s)} style={[styles.chip, picked[s.id] && styles.chipOn]}>
                <Text style={[styles.chipText, picked[s.id] && styles.chipTextOn]}>
                  {picked[s.id] ? "☑" : "☐"} {s.name}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {chosen.length ? (
          <View style={styles.priceRow}>
            <Text style={styles.sizeName}>Quantity</Text>
            <Text style={styles.colHead}>Price ₹ *</Text>
            <Text style={styles.colHead}>MRP ₹ (optional)</Text>
          </View>
        ) : null}
        {chosen.map((s) => {
          const i = sizes.indexOf(s);
          return (
            <View key={s.id} style={styles.priceRow}>
              <Text style={styles.sizeName}>{s.name}</Text>
              <TextInput nativeID={`cp-price-${i}`} style={styles.priceInput} value={picked[s.id].price} onChangeText={(v) => setSize(s.id, "price", v)} placeholder="Price ₹ *" keyboardType="numeric" placeholderTextColor="#999" />
              <TextInput nativeID={`cp-mrp-${i}`} style={styles.priceInput} value={picked[s.id].mrp} onChangeText={(v) => setSize(s.id, "mrp", v)} placeholder="MRP ₹" keyboardType="numeric" placeholderTextColor="#999" />
            </View>
          );
        })}
        <View style={[styles.priceRow, { marginTop: 10 }]}>
          <Text style={styles.sizeName}>Stock</Text>
          <TextInput nativeID="cp-stock" style={styles.priceInput} value={stock} onChangeText={(v) => setStock(num(v))} keyboardType="numeric" />
        </View>
      </View>

      {name ? (
        <View style={styles.preview} nativeID="cp-preview">
          <Text style={styles.previewEmoji}>{cat?.emoji || "🛒"}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.previewName}>{name}</Text>
            <Text style={styles.previewTa}>{nameTa}</Text>
            <Text style={styles.muted}>
              {cat?.name} · {type?.name}
              {chosen.length ? ` · ${chosen.map((s) => s.name).join(" / ")}` : ""}
            </Text>
            {twin ? <Text style={styles.bad}>Already a product with this name.</Text> : null}
          </View>
        </View>
      ) : null}

      <Pressable nativeID="cp-add" disabled={busy} onPress={add} style={[styles.btn, busy && { opacity: 0.6 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>➕ Add product</Text>}
      </Pressable>
      {done ? <Text nativeID="cp-done" style={styles.ok}>{done}</Text> : null}
      <View style={{ height: 100 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 720 },
  back: { alignSelf: "flex-start", paddingVertical: 6 },
  backText: { color: "#1A2E1A", fontWeight: "700", fontSize: 15 },
  h1: { fontSize: 22, fontWeight: "800", color: "#1A2E1A" },
  muted: { color: "#6B7468", fontSize: 13, lineHeight: 19 },
  bad: { color: "#B3261E", fontWeight: "700" },
  ok: { color: "#155724", fontWeight: "700" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#E7E2D6", gap: 6 },
  label: { fontSize: 14, fontWeight: "800", color: "#1A2E1A", marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#FAF7F0" },
  chipOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  chipText: { color: "#1A2E1A", fontWeight: "700" },
  chipTextOn: { color: "#fff" },
  priceRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  sizeName: { width: 90, fontWeight: "800", color: "#1A2E1A" },
  colHead: { flex: 1, fontSize: 12, fontWeight: "700", color: "#6B7468" },
  priceInput: { flex: 1, borderWidth: 1, borderColor: "#E7E2D6", borderRadius: 10, padding: 10, fontSize: 15, backgroundColor: "#FAF7F0", color: "#1A2E1A" },
  preview: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: "#E8F1E4", borderRadius: 12, padding: 14 },
  previewEmoji: { fontSize: 34 },
  previewName: { fontSize: 17, fontWeight: "800", color: "#1A2E1A" },
  previewTa: { fontSize: 14, color: "#333" },
  btn: { backgroundColor: "#1A2E1A", borderRadius: 10, paddingVertical: 14, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});
