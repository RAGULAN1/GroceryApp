import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { showAlert } from "../../lib/alert";
import { PAYMENT_MODES, billLabel, billTotals, fetchBills, paymentLabel, periodRange, saveBill, voidBill } from "../../lib/bills";
import { PAPERS, billText, getPaper, printBill, setPaper, shopHeader } from "../../lib/billPrint";
import { whatsappLink } from "../../lib/orderText";
import { formatPrice, parsePrice } from "../../lib/price";
import { fetchListings } from "../../lib/shops";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);

/** Counter bill (from the shop's products or typed items) -> plain bill for printing / WhatsApp. */
export function counterBill(b, shop) {
  return {
    title: "Bill",
    number: billLabel(b.billNo),
    date: b.createdAt,
    shop: shopHeader(shop),
    customer: { name: b.customerName, phone: b.customerPhone },
    items: b.items,
    subtotal: b.subtotal,
    discount: b.discount,
    total: b.total,
    payment: paymentLabel(b.payment),
    cashGiven: b.cashGiven,
    cancelled: b.status === "void",
  };
}

/** Seller dashboard -> 🧾 Billing: counter billing for walk-in customers. */
export default function BillingTab({ shop }) {
  const { isWide } = useStoreLayout();
  const [products, setProducts] = useState(null);
  const [q, setQ] = useState("");
  const [lines, setLines] = useState([]); // { key, name, unit, price, qty }
  const [discount, setDiscount] = useState("");
  const [payment, setPayment] = useState("cash");
  const [cash, setCash] = useState("");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [extraName, setExtraName] = useState("");
  const [extraPrice, setExtraPrice] = useState("");
  const [paper, setPaperState] = useState(getPaper());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // the bill just saved
  const [history, setHistory] = useState(null);

  useEffect(() => {
    fetchListings(shop.id, { signedIn: true })
      .then((l) => setProducts(l.filter((x) => x.active !== false)))
      .catch(() => setProducts([]));
  }, [shop.id]);

  const loadHistory = useCallback(() => {
    const [from] = periodRange("today");
    fetchBills(shop.id, from)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [shop.id]);
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const sq = q.trim().toLowerCase();
  const shown = useMemo(() => (products || []).filter((p) => !sq || `${p.name} ${p.nameTa || ""}`.toLowerCase().includes(sq)).slice(0, sq ? 40 : 24), [products, sq]);
  const t = billTotals(lines, discount);
  const change = payment === "cash" && Number(cash) > 0 ? Number(cash) - t.total : null;

  const add = (p) =>
    setLines((ls) => {
      const key = p.id;
      const hit = ls.find((l) => l.key === key);
      return hit ? ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { key, name: p.name, unit: p.unit || "", price: String(parsePrice(p.price)), qty: 1 }];
    });
  const addExtra = () => {
    const price = parsePrice(extraPrice);
    if (!extraName.trim() || !(price > 0)) return showAlert("Item and price", "Type the item name and its price.");
    setLines((ls) => [...ls, { key: `x${Date.now()}`, name: extraName.trim(), unit: "", price: String(price), qty: 1 }]);
    setExtraName("");
    setExtraPrice("");
  };
  const setQty = (key, qty) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty: Math.max(0, qty) } : l)).filter((l) => l.qty > 0));
  const setLinePrice = (key, price) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, price } : l)));
  const clear = () => {
    setLines([]);
    setDiscount("");
    setCash("");
    setCustName("");
    setCustPhone("");
    setPayment("cash");
  };

  const save = async (then) => {
    if (!lines.length) return showAlert("Empty bill", "Tap products to add them to the bill.");
    if (lines.some((l) => !(parsePrice(l.price) > 0))) return showAlert("Price missing", "Every item needs a price.");
    if (custPhone && !/^[6-9]\d{9}$/.test(custPhone.replace(/\D/g, "").slice(-10))) return showAlert("Mobile number", "Type a 10-digit mobile number, or leave it empty.");
    setBusy(true);
    try {
      const saved = await saveBill(shop.id, { lines, discount, payment, cashGiven: cash, customerName: custName, customerPhone: custPhone });
      setDone(saved);
      setHistory((h) => [saved, ...(h || [])]);
      clear();
      const bill = counterBill(saved, shop);
      if (then === "print") printBill(bill, paper);
      if (then === "whatsapp") Linking.openURL(whatsappLink(billText(bill), saved.customerPhone));
    } catch (e) {
      showAlert("Could not save the bill", e.message);
    } finally {
      setBusy(false);
    }
  };

  const cancelBill = (b) =>
    showAlert(`Cancel bill ${billLabel(b.billNo)}?`, "It stays in the list as CANCELLED and is not counted in sales.", [
      { text: "No", style: "cancel" },
      {
        text: "Cancel bill",
        onPress: async () => {
          try {
            await voidBill(shop.id, b.id);
            setHistory((h) => h.map((x) => (x.id === b.id ? { ...x, status: "void" } : x)));
          } catch (e) {
            showAlert("Could not cancel", e.message);
          }
        },
      },
    ]);

  const todayTotal = (history || []).filter((b) => b.status !== "void").reduce((s, b) => s + b.total, 0);

  return (
    <View style={{ gap: 14 }}>
      {done ? (
        <View style={styles.doneBox} nativeID="bill-done">
          <Text style={styles.doneTitle}>
            ✅ Bill {billLabel(done.billNo)} saved · {rs(done.total)}
          </Text>
          <View style={styles.row}>
            <Btn label="🖨️ Print" onPress={() => printBill(counterBill(done, shop), paper)} />
            <Btn label="💬 WhatsApp" onPress={() => Linking.openURL(whatsappLink(billText(counterBill(done, shop)), done.customerPhone))} />
            <Btn label="✕" onPress={() => setDone(null)} />
          </View>
        </View>
      ) : null}

      <View style={[{ gap: 14 }, isWide && { flexDirection: "row", alignItems: "flex-start" }]}>
        {/* products to tap */}
        <View style={[styles.card, isWide && { flex: 1.2 }]}>
          <TextInput nativeID="bill-search" value={q} onChangeText={setQ} placeholder="Search your products" placeholderTextColor="#9AA096" style={styles.input} />
          {products === null ? <ActivityIndicator color={COLORS.green} style={{ margin: 16 }} /> : null}
          {products && products.length === 0 ? <Text style={styles.muted}>Add products in &quot;My products&quot; first - or type items below.</Text> : null}
          <View style={styles.tiles}>
            {shown.map((p) => (
              <Pressable key={p.id} nativeID={`tile-${p.id}`} onPress={() => add(p)} style={({ pressed }) => [styles.tile, pressed && { opacity: 0.6 }, p.inStock === false && { opacity: 0.5 }]}>
                <Text style={styles.tileEmoji}>{p.emoji || "🛒"}</Text>
                <Text style={styles.tileName} numberOfLines={2}>
                  {p.name}
                </Text>
                <Text style={styles.tilePrice}>
                  {rs(parsePrice(p.price))}
                  {p.unit ? <Text style={styles.tileUnit}> /{p.unit}</Text> : null}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Item not in the list</Text>
          <View style={styles.row}>
            <TextInput nativeID="extra-name" value={extraName} onChangeText={setExtraName} placeholder="Item name" placeholderTextColor="#9AA096" style={[styles.input, { flex: 2, minWidth: 140 }]} />
            <TextInput nativeID="extra-price" value={extraPrice} onChangeText={(v) => setExtraPrice(v.replace(/[^\d.]/g, ""))} placeholder="₹ Price" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 80 }]} />
            <Btn solid nativeID="extra-add" label="＋ Add" onPress={addExtra} />
          </View>
        </View>

        {/* the bill */}
        <View style={[styles.card, isWide && { flex: 1 }]} nativeID="bill-box">
          <View style={styles.rowBetween}>
            <Text style={styles.h2}>🧾 New bill</Text>
            {lines.length ? <Btn label="Clear" onPress={clear} /> : null}
          </View>
          {lines.length === 0 ? <Text style={styles.muted}>Tap products to add them.</Text> : null}
          {lines.map((l) => (
            <View key={l.key} style={styles.line}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lineName}>{l.name}</Text>
                <View style={styles.row}>
                  <Text style={styles.mu}>₹</Text>
                  <TextInput value={String(l.price)} onChangeText={(v) => setLinePrice(l.key, v.replace(/[^\d.]/g, ""))} keyboardType="numeric" style={styles.priceInput} />
                  {l.unit ? <Text style={styles.mu}>/{l.unit}</Text> : null}
                </View>
              </View>
              <View style={styles.qty}>
                <Pressable onPress={() => setQty(l.key, l.qty - 1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>−</Text>
                </Pressable>
                <Text style={styles.qtyText}>{l.qty}</Text>
                <Pressable onPress={() => setQty(l.key, l.qty + 1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>+</Text>
                </Pressable>
              </View>
              <Text style={styles.lineTotal}>{rs(parsePrice(l.price) * l.qty)}</Text>
            </View>
          ))}

          <View style={styles.sumRow}>
            <Text>Subtotal</Text>
            <Text>{rs(t.subtotal)}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text>Discount ₹</Text>
            <TextInput nativeID="bill-discount" value={discount} onChangeText={(v) => setDiscount(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder="0" placeholderTextColor="#9AA096" style={styles.priceInput} />
          </View>
          <View style={[styles.sumRow, styles.totalRow]}>
            <Text style={styles.total}>TOTAL</Text>
            <Text style={styles.total} nativeID="bill-total">
              {rs(t.total)}
            </Text>
          </View>

          <View style={styles.row}>
            {PAYMENT_MODES.map(([k, l]) => (
              <Pressable key={k} nativeID={`pay-${k}`} onPress={() => setPayment(k)} style={[styles.chip, payment === k && styles.chipOn]}>
                <Text style={[styles.chipText, payment === k && { color: "#fff" }]}>{l}</Text>
              </Pressable>
            ))}
          </View>
          {payment === "cash" ? (
            <View style={styles.row}>
              <TextInput nativeID="bill-cash" value={cash} onChangeText={(v) => setCash(v.replace(/[^\d.]/g, ""))} placeholder="Cash given ₹" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
              {change != null ? <Text style={[styles.change, change < 0 && { color: COLORS.danger }]}>{change < 0 ? `Short ${rs(-change)}` : `Change ${rs(change)}`}</Text> : null}
            </View>
          ) : null}
          <View style={styles.row}>
            <TextInput value={custPhone} onChangeText={setCustPhone} placeholder="Customer mobile (optional)" keyboardType="phone-pad" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 140 }]} />
            <TextInput value={custName} onChangeText={setCustName} placeholder="Name (optional)" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 120 }]} />
          </View>
          <View style={styles.row}>
            <Text style={styles.mu}>Printer paper:</Text>
            {PAPERS.map(([k, l]) => (
              <Pressable
                key={k}
                onPress={() => {
                  setPaper(k);
                  setPaperState(k);
                }}
                style={[styles.chipSm, paper === k && styles.chipOn]}
              >
                <Text style={[styles.chipSmText, paper === k && { color: "#fff" }]}>{l}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <Btn solid busy={busy} nativeID="bill-print" label="🖨️ Save & print" onPress={() => save("print")} />
            <Btn busy={busy} nativeID="bill-wa" label="💬 Save & WhatsApp" onPress={() => save("whatsapp")} />
            <Btn busy={busy} nativeID="bill-save" label="💾 Save only" onPress={() => save()} />
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.h2}>Today&apos;s bills</Text>
          <Text style={styles.h2} nativeID="today-total">
            {rs(todayTotal)}
          </Text>
        </View>
        {history === null ? <ActivityIndicator color={COLORS.green} /> : null}
        {history && history.length === 0 ? <Text style={styles.muted}>No bills yet today.</Text> : null}
        <ScrollView style={{ maxHeight: 420 }} nestedScrollEnabled>
          {(history || []).map((b) => (
            <View key={b.id} style={[styles.histRow, b.status === "void" && { opacity: 0.5 }]} nativeID={`hist-${b.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lineName, b.status === "void" && { textDecorationLine: "line-through" }]}>
                  {billLabel(b.billNo)} · {rs(b.total)} · {paymentLabel(b.payment)}
                  {b.status === "void" ? " · CANCELLED" : ""}
                </Text>
                <Text style={styles.mu}>
                  {new Date(b.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · {b.items.length} items
                  {b.customerPhone ? ` · ${b.customerName ? `${b.customerName} ` : ""}${b.customerPhone}` : ""}
                </Text>
              </View>
              <Btn label="🖨️" onPress={() => printBill(counterBill(b, shop), paper)} />
              <Btn label="💬" onPress={() => Linking.openURL(whatsappLink(billText(counterBill(b, shop)), b.customerPhone))} />
              {b.status !== "void" ? <Btn danger label="✕" onPress={() => cancelBill(b)} /> : null}
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function Btn({ label, onPress, solid, danger, busy, nativeID }) {
  return (
    <Pressable nativeID={nativeID} onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.btnSolid, danger && styles.btnDanger, busy && { opacity: 0.6 }]}>
      <Text style={[styles.btnText, solid && { color: "#fff" }, danger && { color: COLORS.danger }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, backgroundColor: "#FFFDF8", color: COLORS.text },
  muted: { color: COLORS.muted, textAlign: "center", marginVertical: 8 },
  mu: { color: COLORS.muted, fontSize: 13 },
  label: { fontWeight: "700", color: COLORS.text, marginTop: 4 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: 108, minHeight: 92, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 8, backgroundColor: "#FFFDF8", gap: 2 },
  tileEmoji: { fontSize: 20 },
  tileName: { fontWeight: "700", color: COLORS.text, fontSize: 13 },
  tilePrice: { color: COLORS.terracotta, fontWeight: "800" },
  tileUnit: { color: COLORS.muted, fontWeight: "400", fontSize: 11 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "#F0ECE2", paddingVertical: 6 },
  lineName: { fontWeight: "700", color: COLORS.text },
  lineTotal: { width: 74, textAlign: "right", fontWeight: "800", color: COLORS.text },
  priceInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, width: 70, fontSize: 14, color: COLORS.text },
  qty: { flexDirection: "row", alignItems: "center", gap: 6 },
  qtyBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { color: "#fff", fontSize: 18, fontWeight: "800", lineHeight: 20 },
  qtyText: { minWidth: 22, textAlign: "center", fontWeight: "800" },
  sumRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalRow: { borderTopWidth: 1, borderTopColor: COLORS.text, paddingTop: 6 },
  total: { fontSize: 22, fontWeight: "800", color: COLORS.text },
  change: { fontWeight: "800", color: "#155724", fontSize: 16 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "700" },
  chipSm: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 },
  chipSmText: { color: COLORS.text, fontSize: 12 },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, alignItems: "center" },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnDanger: { borderColor: COLORS.danger },
  btnText: { color: COLORS.green, fontWeight: "700" },
  doneBox: { backgroundColor: "#E8F5E9", borderColor: "#4CAF50", borderWidth: 2, borderRadius: 12, padding: 12, gap: 8 },
  doneTitle: { fontSize: 16, fontWeight: "800", color: "#155724" },
  histRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#F0ECE2" },
});
