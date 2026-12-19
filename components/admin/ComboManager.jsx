import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { deleteCombo, discountRuleText, priceCombo, saveCombo, setComboActive, useCombos } from "../../lib/combos";
import { formatPrice } from "../../lib/price";
import { ComboPicture } from "../store/ComboPackImage";
import { FChip, FRow, FSearch, FilterPanel } from "./AdminFilters";
import { pickPhotoWeb } from "../../lib/customImages";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const DEFAULT_SLABS = [
  { min: 500, percent: 5 },
  { min: 1000, percent: 8 },
  { min: 1500, percent: 10 },
];
const EMPTY = { name: "", nameTa: "", description: "", emoji: "🎁", items: [], discountType: "slabs", discount: 10, slabs: DEFAULT_SLABS, customizable: true, active: true };

/**
 * Admin -> 🎁 Combos: create, add products to, edit, activate/deactivate and delete combo offers.
 * products: admin catalogue (all products, including inactive ones).
 */
export default function ComboManager({ products, canEdit = true, canDelete = true }) {
  const allCombos = useCombos();
  const [listSearch, setListSearch] = useState("");
  const [listShow, setListShow] = useState("all");
  const lq = listSearch.trim().toLowerCase();
  const combos = allCombos.filter(
    (c) =>
      (listShow === "all" || (listShow === "active" ? c.active : !c.active)) &&
      (!lq || c.name.toLowerCase().includes(lq) || (c.nameTa || "").includes(listSearch.trim())),
  );
  const [editing, setEditing] = useState(null); // combo being created/edited
  const [busy, setBusy] = useState("");
  const [search, setSearch] = useState("");

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const pickable = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => !p.hidden && (p.name.toLowerCase().includes(q) || (p.nameTa || "").includes(search.trim())))
      .slice(0, 8);
  }, [products, search]);

  const startNew = () => {
    setSearch("");
    setEditing({ ...EMPTY, items: [] });
  };
  const startEdit = (c) => {
    setSearch("");
    setEditing({ ...c, items: c.items.map((i) => ({ ...i })), slabs: (c.slabs && c.slabs.length ? c.slabs : DEFAULT_SLABS).map((x) => ({ ...x })) });
  };
  const change = (key, value) => setEditing((e) => ({ ...e, [key]: value }));

  const addItem = (p) => {
    setEditing((e) => {
      const existing = e.items.find((i) => i.productId === p.id);
      const items = existing ? e.items.map((i) => (i.productId === p.id ? { ...i, qty: i.qty + 1 } : i)) : [...e.items, { productId: p.id, qty: 1 }];
      return { ...e, items };
    });
    setSearch("");
  };
  const setQty = (productId, qty) =>
    setEditing((e) => ({ ...e, items: qty <= 0 ? e.items.filter((i) => i.productId !== productId) : e.items.map((i) => (i.productId === productId ? { ...i, qty } : i)) }));

  const setSlab = (idx, key, value) =>
    setEditing((e) => ({ ...e, slabs: e.slabs.map((x, i) => (i === idx ? { ...x, [key]: value.replace(/[^\d.]/g, "") } : x)) }));
  const addSlab = () =>
    setEditing((e) => {
      const last = e.slabs[e.slabs.length - 1];
      return { ...e, slabs: [...e.slabs, { min: last ? Number(last.min) + 500 : 500, percent: last ? Number(last.percent) + 2 : 5 }] };
    });
  const removeSlab = (idx) => setEditing((e) => ({ ...e, slabs: e.slabs.filter((_, i) => i !== idx) }));

  const save = async () => {
    if (!editing.name.trim()) return showAlert("Name needed", "Please give the combo a name.");
    if (editing.items.length < 2) return showAlert("Add products", "A combo needs at least 2 products.");
    const pr = priceCombo(editing, products);
    if (pr.price <= 0) return showAlert("Check discount", "The discount is bigger than the total. Please lower it.");
    setBusy("save");
    try {
      await saveCombo(editing);
      setEditing(null);
      showAlert("Saved ✓", "Combo saved. It shows on the website under Combo & Offers.");
    } catch (e) {
      showAlert("Could not save", `${e.message}\n\nMake sure you are logged in as the admin.`);
    } finally {
      setBusy("");
    }
  };

  const toggle = async (c) => {
    setBusy(c.id);
    try {
      await setComboActive(c, !c.active);
    } catch (e) {
      showAlert("Error", e.message);
    } finally {
      setBusy("");
    }
  };

  const remove = (c) =>
    showAlert("Remove combo", `Remove "${c.name}"? It goes to the 🗑 Bin - only the owner can restore it or delete it for good.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          setBusy(c.id);
          try {
            await deleteCombo(c);
          } catch (e) {
            showAlert("Error", e.message);
          } finally {
            setBusy("");
          }
        },
      },
    ]);

  const pickPicture = async () => {
    try {
      const data = await pickPhotoWeb(1000, 0.8, false); // keep the picture's own shape (banners are wide)
      if (data) change("newImage", data);
    } catch (e) {
      showAlert("Picture", e.message);
    }
  };

  // ---------- editor ----------
  if (editing) {
    const pr = priceCombo(editing, products);
    const hasOwnPicture = editing.newImage ? true : editing.newImage === "" ? false : !!editing.imageV;
    return (
      <View style={styles.wrap}>
        <Text style={styles.title}>{editing.path || editing.builtin ? "✏️ Edit combo" : "➕ Create combo"}</Text>

        <View style={styles.card}>
          <Label>Combo name *</Label>
          <TextInput style={styles.input} value={editing.name} onChangeText={(v) => change("name", v)} placeholder="e.g. Daily Home Essentials" placeholderTextColor="#aaa" />
          <Label>Tamil name</Label>
          <TextInput style={styles.input} value={editing.nameTa} onChangeText={(v) => change("nameTa", v)} placeholder="e.g. அன்றாட வீட்டுத் தேவைகள் காம்போ" placeholderTextColor="#aaa" />
          <Label>Short description</Label>
          <TextInput style={[styles.input, { minHeight: 60 }]} multiline value={editing.description} onChangeText={(v) => change("description", v)} placeholder="What's inside and why it's a good deal" placeholderTextColor="#aaa" />
          <Label>Emoji</Label>
          <TextInput style={[styles.input, { width: 80 }]} value={editing.emoji} onChangeText={(v) => change("emoji", v)} />

          <Label>Combo picture</Label>
          <View style={{ borderRadius: 12, overflow: "hidden", maxWidth: 420, marginTop: 6 }}>
            <ComboPicture
              combo={editing}
              pending={editing.newImage}
              lines={pr.lines}
              emoji={editing.emoji || "🎁"}
              height={220}
              headline={pr.savePercent > 0 ? `SAVE\n${pr.savePercent}%` : "COMBO\nPACK"}
              title={editing.name || "Your combo"}
            />
          </View>
          <Text style={[styles.muted, { marginTop: 6 }]}>
            {hasOwnPicture
              ? "Your own picture is used." + (editing.newImage ? " (Tap Save combo to keep it.)" : "")
              : "Automatic picture - made from the products in this combo. Upload your own if you like."}
          </Text>
          <View style={[styles.btnRow, { marginTop: 8, flexWrap: "wrap" }]}>
            <Pressable style={styles.editBtn} onPress={pickPicture}>
              <Text style={styles.editText}>📷 {hasOwnPicture ? "Change picture" : "Upload picture"}</Text>
            </Pressable>
            {hasOwnPicture ? (
              <Pressable style={styles.delBtn} onPress={() => change("newImage", "")}>
                <Text style={styles.delText}>Use automatic picture</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Products in this combo ({editing.items.length})</Text>
          <TextInput style={styles.input} value={search} onChangeText={setSearch} placeholder="🔍 Search a product to add (English or தமிழ்)" placeholderTextColor="#aaa" />
          {pickable.map((p) => (
            <Pressable key={p.id} style={styles.pickRow} onPress={() => addItem(p)}>
              <Text style={styles.pickName} numberOfLines={1}>
                {p.emoji} {p.name} <Text style={styles.muted}>· {p.unit}</Text>
              </Text>
              <Text style={styles.pickAdd}>+ Add · {formatPrice(p.price)}</Text>
            </Pressable>
          ))}

          {editing.items.length === 0 ? <Text style={[styles.muted, { marginTop: 10 }]}>No products yet - search above and tap &quot;+ Add&quot;.</Text> : null}
          {editing.items.map((i) => {
            const p = byId.get(i.productId);
            return (
              <View key={i.productId} style={styles.itemRow}>
                <Text style={styles.itemName} numberOfLines={2}>
                  {p ? `${p.emoji || ""} ${p.name}` : `Missing product (${i.productId})`}
                  {p ? <Text style={styles.muted}>{`  ${p.unit} · ${formatPrice(p.price)}`}</Text> : null}
                </Text>
                <View style={styles.qtyBox}>
                  <Pressable style={styles.qtyBtn} onPress={() => setQty(i.productId, i.qty - 1)}>
                    <Text style={styles.qtyBtnText}>−</Text>
                  </Pressable>
                  <Text style={styles.qty}>{i.qty}</Text>
                  <Pressable style={styles.qtyBtn} onPress={() => setQty(i.productId, i.qty + 1)}>
                    <Text style={styles.qtyBtnText}>+</Text>
                  </Pressable>
                </View>
                <Pressable onPress={() => setQty(i.productId, 0)} style={styles.removeBtn}>
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Price & discount</Text>
          <View style={styles.discRow}>
            {[
              ["slabs", "% by total (slabs)"],
              ["percent", "Fixed % off"],
              ["amount", "₹ off"],
              ["fixed", "Fixed kit price ₹"],
            ].map(([k, label]) => (
              <Pressable key={k} onPress={() => change("discountType", k)} style={[styles.discBtn, editing.discountType === k && styles.discBtnOn]}>
                <Text style={[styles.discBtnText, editing.discountType === k && { color: "#fff" }]}>{label}</Text>
              </Pressable>
            ))}
            {editing.discountType !== "slabs" ? (
              <TextInput
                style={[styles.input, { flex: 1, minWidth: 80, marginTop: 0 }]}
                keyboardType="numeric"
                value={String(editing.discount ?? "")}
                onChangeText={(v) => change("discount", v.replace(/[^\d.]/g, ""))}
              />
            ) : null}
          </View>
          {editing.discountType === "slabs" ? (
            <View style={{ marginTop: 10 }}>
              <Text style={styles.muted}>The bigger the combo total, the bigger the discount. Customers who add more products get a higher slab.</Text>
              <View style={[styles.slabRow, { marginTop: 8 }]}>
                <Text style={[styles.slabHead, { flex: 1 }]}>If total is at least (₹)</Text>
                <Text style={[styles.slabHead, { width: 90 }]}>Discount %</Text>
                <View style={{ width: 34 }} />
              </View>
              {(editing.slabs || []).map((sl, idx) => (
                <View key={idx} style={styles.slabRow}>
                  <TextInput style={[styles.input, { flex: 1, marginTop: 0 }]} keyboardType="numeric" value={String(sl.min)} onChangeText={(v) => setSlab(idx, "min", v)} />
                  <TextInput style={[styles.input, { width: 90, marginTop: 0 }]} keyboardType="numeric" value={String(sl.percent)} onChangeText={(v) => setSlab(idx, "percent", v)} />
                  <Pressable onPress={() => removeSlab(idx)} style={[styles.removeBtn, { width: 34, alignItems: "center" }]}>
                    <Text style={styles.removeText}>✕</Text>
                  </Pressable>
                </View>
              ))}
              <Pressable onPress={addSlab} style={{ marginTop: 6 }}>
                <Text style={{ color: ACCENT, fontWeight: "800" }}>+ Add slab</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.sum}>
            <Row label="Total of items" value={formatPrice(pr.total)} />
            <Row label={`Discount${pr.discountPercent != null ? ` (${pr.discountPercent}%)` : ""}`} value={`− ${formatPrice(pr.discountAmount)}`} accent />
            <Row label="Combo price (customer pays)" value={formatPrice(pr.price)} big />
            <Text style={styles.muted}>Customer saves {pr.savePercent}%</Text>
            {pr.next ? <Text style={styles.muted}>{`Customers see: "Add ${formatPrice(pr.next.need)} more to get ${pr.next.percent}% off"`}</Text> : null}
          </View>
          <View style={{ gap: 6 }}>
            <Text style={styles.cardTitle}>🪔 Festival kit?</Text>
            <View style={styles.discRow}>
              {["", "Pongal", "Deepavali", "Ramzan", "Christmas", "Ganesh Chaturthi"].map((k) => (
                <Pressable key={k || "none"} nativeID={`festival-${k || "none"}`} onPress={() => change("festival", k)} style={[styles.discBtn, (editing.festival || "") === k && styles.discBtnOn]}>
                  <Text style={[styles.discBtnText, (editing.festival || "") === k && { color: "#fff" }]}>{k || "Not a festival kit"}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.muted}>Festival kits show in their own &quot;🪔 Festival kits&quot; section on Home and Offers. Use &quot;Fixed kit price ₹&quot; for a fixed price.</Text>
          </View>
          <View style={styles.activeRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Customers can customise</Text>
              <Text style={styles.muted}>Let customers add/remove products and change quantities. The price and discount update by themselves.</Text>
            </View>
            <Switch value={editing.customizable !== false} onValueChange={(v) => change("customizable", v)} trackColor={{ true: "#7FB27F" }} thumbColor={editing.customizable !== false ? GREEN : "#ccc"} />
          </View>
          <View style={styles.activeRow}>
            <Text style={styles.cardTitle}>Show on website</Text>
            <Switch value={editing.active !== false} onValueChange={(v) => change("active", v)} trackColor={{ true: "#7FB27F" }} thumbColor={editing.active !== false ? GREEN : "#ccc"} />
          </View>
        </View>

        <View style={styles.btnRow}>
          <Pressable style={styles.cancelBtn} onPress={() => setEditing(null)} disabled={busy === "save"}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          <Pressable style={[styles.saveBtn, busy === "save" && { opacity: 0.6 }]} onPress={save} disabled={busy === "save"}>
            {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>💾 Save combo</Text>}
          </Pressable>
        </View>
        <View style={{ height: 120 }} />
      </View>
    );
  }

  // ---------- list ----------
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>🎁 Combo & Offers</Text>
      <Text style={styles.sub}>Bundle products together at a discount. Active combos show on the website under &quot;Combo & Offers&quot;.</Text>
      {canEdit ? (
        <Pressable style={styles.createBtn} onPress={startNew}>
          <Text style={styles.createText}>➕ Create new combo</Text>
        </Pressable>
      ) : (
        <Text style={styles.viewOnly}>👁 View only - you can see combos but not change them</Text>
      )}

      {allCombos.length > 1 ? (
        <View style={{ marginTop: 12 }}>
          <FilterPanel active={!!lq || listShow !== "all"} onClear={() => { setListSearch(""); setListShow("all"); }} count={combos.length} noun="combos">
            <FSearch value={listSearch} onChange={setListSearch} placeholder="Search combos" />
            <FRow label="Show:">
              {[["all", "All"], ["active", "● Active"], ["inactive", "○ Inactive"]].map(([k, l]) => <FChip key={k} label={l} active={listShow === k} onPress={() => setListShow(k)} />)}
            </FRow>
          </FilterPanel>
        </View>
      ) : null}
      {combos.length === 0 ? <Text style={[styles.muted, { textAlign: "center", marginTop: 20 }]}>{allCombos.length ? "No combos match." : "No combos yet."}</Text> : null}
      {combos.map((c) => {
        const pr = priceCombo(c, products);
        return (
          <View key={c.id} style={[styles.card, !c.active && { opacity: 0.6 }]}>
            <View style={{ borderRadius: 12, overflow: "hidden", marginBottom: 10, maxWidth: 420 }}>
              <ComboPicture combo={c} lines={pr.lines} emoji={c.emoji || "🎁"} height={180} headline={pr.savePercent > 0 ? `SAVE\n${pr.savePercent}%` : "COMBO\nPACK"} title={c.name} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <Text style={{ fontSize: 30 }}>{c.emoji || "🎁"}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.comboName}>{c.name}</Text>
                {c.nameTa ? <Text style={styles.muted}>{c.nameTa}</Text> : null}
                <Text style={styles.muted}>
                  {c.items.length} products · Total {formatPrice(pr.total)} · Discount {discountRuleText(c)}{c.customizable !== false ? " · customisable" : ""}
                </Text>
                <Text style={styles.comboPrice}>
                  Combo price {formatPrice(pr.price)} <Text style={styles.muted}>(save {pr.savePercent}%)</Text>
                </Text>
                {!pr.available ? <Text style={styles.warn}>⚠ Some products are inactive or out of stock - customers can&apos;t buy this combo.</Text> : null}
              </View>
              <Pressable
                onPress={() => toggle(c)}
                disabled={!canEdit || busy === c.id}
                style={[styles.pill, c.active ? styles.pillOn : styles.pillOff, busy === c.id && { opacity: 0.5 }]}
              >
                <Text style={[styles.pillText, { color: c.active ? "#155724" : "#721C24" }]}>{busy === c.id ? "..." : c.active ? "● Active" : "○ Inactive"}</Text>
              </Pressable>
            </View>
            {canEdit || canDelete ? (
              <View style={styles.btnRow}>
                {canEdit ? (
                  <Pressable style={styles.editBtn} onPress={() => startEdit(c)}>
                    <Text style={styles.editText}>✏️ Edit / add products</Text>
                  </Pressable>
                ) : null}
                {canDelete ? (
                  <Pressable style={styles.delBtn} onPress={() => remove(c)}>
                    <Text style={styles.delText}>🗑 Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={{ height: 120 }} />
    </View>
  );
}

const Label = ({ children }) => <Text style={styles.label}>{children}</Text>;
const Row = ({ label, value, accent, big }) => (
  <View style={styles.sumRow}>
    <Text style={[styles.sumLabel, big && { fontWeight: "900", color: GREEN, fontSize: 15 }]}>{label}</Text>
    <Text style={[styles.sumValue, accent && { color: ACCENT }, big && { fontSize: 20 }]}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  wrap: { paddingTop: 8 },
  title: { fontSize: 22, fontWeight: "bold", color: GREEN },
  sub: { fontSize: 13, color: "#777", marginTop: 4, marginBottom: 12 },
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#eee", padding: 14, marginTop: 12 },
  cardTitle: { fontSize: 15, fontWeight: "800", color: GREEN },
  label: { fontSize: 12, fontWeight: "700", color: "#555", marginTop: 10 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, padding: 10, marginTop: 6, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  muted: { fontSize: 12, color: "#888" },
  viewOnly: { fontSize: 12, color: "#856404", backgroundColor: "#FFF3CD", borderRadius: 8, padding: 10, textAlign: "center", fontWeight: "700" },
  warn: { fontSize: 12, color: "#856404", fontWeight: "700", marginTop: 4 },
  pickRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#f0f0f0" },
  pickName: { flex: 1, fontSize: 13, color: "#222" },
  pickAdd: { fontSize: 12, fontWeight: "800", color: ACCENT },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#f2f2f2" },
  itemName: { flex: 1, fontSize: 13, color: "#222", fontWeight: "600" },
  qtyBox: { flexDirection: "row", alignItems: "center", backgroundColor: GREEN, borderRadius: 8 },
  qtyBtn: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  qty: { color: "#fff", fontWeight: "800", minWidth: 20, textAlign: "center" },
  removeBtn: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 6, backgroundColor: "#F8D7DA" },
  removeText: { color: "#721C24", fontWeight: "700", fontSize: 11 },
  discRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" },
  slabRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  slabHead: { fontSize: 12, fontWeight: "700", color: "#555" },
  discBtn: { borderWidth: 1.5, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  discBtnOn: { backgroundColor: ACCENT, borderColor: ACCENT },
  discBtnText: { fontWeight: "800", color: "#444" },
  sum: { marginTop: 12, gap: 4 },
  sumRow: { flexDirection: "row", justifyContent: "space-between" },
  sumLabel: { fontSize: 13, color: "#555" },
  sumValue: { fontSize: 14, fontWeight: "800", color: GREEN },
  activeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  cancelBtn: { borderWidth: 1.5, borderColor: "#ccc", borderRadius: 12, paddingHorizontal: 18, justifyContent: "center" },
  cancelText: { color: "#555", fontWeight: "700" },
  saveBtn: { flex: 1, backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  createBtn: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  createText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  comboName: { fontSize: 16, fontWeight: "900", color: GREEN },
  comboPrice: { fontSize: 15, fontWeight: "900", color: ACCENT, marginTop: 4 },
  pill: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1.5 },
  pillOn: { backgroundColor: "#D4EDDA", borderColor: "#7FB27F" },
  pillOff: { backgroundColor: "#F8D7DA", borderColor: "#E8A1A8" },
  pillText: { fontSize: 12, fontWeight: "800" },
  editBtn: { flex: 1, backgroundColor: "#CCE5FF", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  editText: { color: "#004085", fontWeight: "700" },
  delBtn: { backgroundColor: "#F8D7DA", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center" },
  delText: { color: "#721C24", fontWeight: "700" },
});
