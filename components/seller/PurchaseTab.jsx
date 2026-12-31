import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { addStock } from "../../lib/bills";
import { fetchListings, stockOf } from "../../lib/shops";
import { addSupplierDue, closePurchaseOrder, latestRates, loadPurchaseOrders, loadStockIns, purchaseOrderText, recordStockIn, savePurchaseOrder } from "../../lib/shopBooks";
import { loadSuppliers } from "../../lib/suppliers";
import { whatsappLink } from "../../lib/orderText";
import { shopCan } from "../../lib/roles";
import { formatPrice } from "../../lib/price";

const LOW = 5; // same as Stock report: 5 or fewer left = low
const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const num = (v) => String(v).replace(/[^\d.]/g, "").slice(0, 7);
const lastSups = (shopId) => {
  try {
    return JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(`kv_stock_sup_${shopId}`)) || "{}");
  } catch {
    return {};
  }
};
const niceDay = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");

/**
 * Shop app -> Billing -> 🧾 Order from supplier: low-stock products become a list for a supplier, sent on
 * WhatsApp. The order stays open till the goods come; then one tap adds the stock (and the supplier due).
 */
export default function PurchaseTab({ shop }) {
  const { t } = useLang();
  const canAdd = shopCan(shop, "stock:add");
  const by = shop.team?.name || "";
  const [list, setList] = useState(null);
  const [sups, setSups] = useState(null);
  const [orders, setOrders] = useState([]);
  const [rates, setRates] = useState({});
  const [supId, setSupId] = useState("");
  const [pick, setPick] = useState({}); // listingId -> qty (string) for the new order
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [recv, setRecv] = useState(null); // { id, rows: { lid: { qty, rate } }, credit, billNo }
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    fetchListings(shop.id, { signedIn: true }).then(setList, (e) => {
      setList([]);
      showAlert(t("Could not load"), e.message);
    });
    loadSuppliers(shop.id).then((l) => setSups(l.filter((x) => x.active !== false)), () => setSups([]));
    loadPurchaseOrders(shop.id).then(setOrders, () => setOrders([]));
    loadStockIns(shop.id, new Date(Date.now() - 365 * 86400000).toISOString()).then((l) => setRates(latestRates(l)), () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per shop
  }, [shop.id]);

  const remembered = useMemo(() => lastSups(shop.id), [shop.id]);
  const low = useMemo(() => (list || []).filter((p) => p.active !== false && stockOf(p) !== null && stockOf(p) <= LOW), [list]);
  const suggest = (p) => String(Math.max(1, LOW * 2 - Math.max(0, stockOf(p) ?? 0)));
  // the supplier's own low items first (ticked), then the other low items
  const rows = useMemo(() => {
    const extra = Object.keys(pick).filter((id) => !low.some((p) => p.id === id)).map((id) => (list || []).find((p) => p.id === id)).filter(Boolean);
    const all = [...low, ...extra];
    return all.sort((a, b) => (remembered[b.id] === supId) - (remembered[a.id] === supId) || String(a.name).localeCompare(String(b.name)));
  }, [low, list, pick, remembered, supId]);
  const sq = q.trim().toLowerCase();
  const found = sq ? (list || []).filter((p) => !rows.some((r) => r.id === p.id) && `${p.name} ${p.nameTa || ""} ${p.code || ""}`.toLowerCase().includes(sq.replace(/^#/, ""))).slice(0, 8) : [];

  const chooseSup = (id) => {
    setSupId(id);
    // tick this supplier's low items; products ticked by hand stay ticked
    setPick((m) => {
      const next = { ...m };
      for (const p of low) if (remembered[p.id] === id && next[p.id] === undefined) next[p.id] = suggest(p);
      return next;
    });
  };
  const toggle = (p) =>
    setPick((m) => {
      const n = { ...m };
      if (n[p.id] !== undefined) delete n[p.id];
      else n[p.id] = suggest(p);
      return n;
    });
  const sup = (sups || []).find((x) => x.id === supId);
  const items = rows.filter((p) => Number(pick[p.id]) > 0).map((p) => ({ listingId: p.id, name: p.name, unit: p.unit, qty: Number(pick[p.id]), rate: rates[p.id] || 0 }));

  const make = async (send) => {
    if (!sup) return showAlert(t("Choose the supplier"), t("Tap the supplier you are ordering from."));
    if (!items.length) return showAlert(t("Nothing to order"), t("Tick the products and type how many."));
    setBusy("make");
    try {
      const po = await savePurchaseOrder(shop.id, { supplierId: sup.id, supplierName: sup.name, supplierPhone: sup.phone, items }, by);
      setOrders((o) => [po, ...o]);
      setPick({});
      setSupId("");
      if (send) Linking.openURL(whatsappLink(purchaseOrderText(shop.shopName, items), sup.phone));
      else showAlert(t("Saved"), t("The order is saved. Tap \"Goods came\" when the items arrive."));
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy("");
    }
  };

  const openRecv = (po) =>
    setRecv({ id: po.id, rows: Object.fromEntries(po.items.map((x) => [x.listingId, { qty: String(x.qty), rate: String(rates[x.listingId] || x.rate || "") }])), credit: false, billNo: "" });
  const receive = async (po) => {
    const got = po.items.map((x) => ({ ...x, qty: Number(recv.rows[x.listingId]?.qty) || 0, rate: Number(recv.rows[x.listingId]?.rate) || 0 })).filter((x) => x.qty > 0);
    if (!got.length) return showAlert(t("How many?"), t("Type how many came in."));
    setBusy(po.id);
    const done = [];
    try {
      for (const x of got) {
        const now = await addStock(shop.id, x.listingId, x.qty);
        setList((l) => (l || []).map((p) => (p.id === x.listingId ? { ...p, stockQty: now } : p)));
        await recordStockIn(shop.id, { listingId: x.listingId, name: x.name, unit: x.unit, qty: x.qty, buyRate: x.rate }, by).catch(() => {});
        done.push(x);
      }
      const total = got.reduce((a, x) => a + x.qty * x.rate, 0);
      if (recv.credit && total > 0)
        await addSupplierDue(shop.id, { supplierId: po.supplierId, supplierName: po.supplierName, type: "bill", amount: total, billNo: recv.billNo, note: `Order ${niceDay(po.at)} · ${got.length} items` }, by).catch(() =>
          showAlert(t("Stock added"), t("The supplier due could not be saved. Add it in Suppliers -> Supplier dues.")),
        );
      const saved = await closePurchaseOrder(shop.id, po.id, "received", got, by);
      setOrders((o) => o.map((x) => (x.id === po.id ? saved : x)));
      setRates((r) => ({ ...r, ...Object.fromEntries(got.filter((x) => x.rate > 0).map((x) => [x.listingId, x.rate])) }));
      setRecv(null);
      showAlert(t("Stock added"), `${got.length} ${t("products")}${recv.credit && total > 0 ? ` · ${t("Supplier due")} ${rs(total)}` : ""}`);
    } catch (e) {
      showAlert(t("Could not save"), `${done.length} / ${got.length} · ${e.message}`);
    } finally {
      setBusy("");
    }
  };
  const cancel = (po) =>
    showAlert(t("Cancel this order?"), po.supplierName, [
      { text: t("No"), style: "cancel" },
      {
        text: t("Cancel order"),
        style: "destructive",
        onPress: async () => {
          try {
            const saved = await closePurchaseOrder(shop.id, po.id, "cancelled", [], by);
            setOrders((o) => o.map((x) => (x.id === po.id ? saved : x)));
          } catch (e) {
            showAlert(t("Could not save"), e.message);
          }
        },
      },
    ]);

  if (list === null || sups === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  const open = orders.filter((o) => o.status === "open");
  const closed = orders.filter((o) => o.status !== "open");

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card} nativeID="po-new">
        <Text style={styles.h2}>🧾 {t("Order from supplier")}</Text>
        <Text style={styles.muted}>{t("Products with 5 or fewer left are listed. Choose the supplier, check the numbers and send the list on WhatsApp.")}</Text>
        {!sups.length ? (
          <Text style={styles.warn} nativeID="po-no-sup">{t("No suppliers yet. Add your suppliers in Suppliers first (needs the My products tick).")}</Text>
        ) : (
          <>
            <Text style={styles.label}>{t("Supplier")}</Text>
            <View style={styles.row}>
              {sups.map((x) => (
                <Pressable key={x.id} nativeID={`po-sup-${x.id}`} onPress={() => chooseSup(supId === x.id ? "" : x.id)} style={[styles.chip, supId === x.id && styles.chipOn]}>
                  <Text style={[styles.chipText, supId === x.id && { color: "#fff" }]}>{x.name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        {rows.length ? (
          rows.map((p) => {
            const on = pick[p.id] !== undefined;
            return (
              <View key={p.id} nativeID={`po-row-${p.id}`} style={styles.pickRow}>
                <Pressable nativeID={`po-tick-${p.id}`} onPress={() => toggle(p)} style={{ flex: 1 }} hitSlop={4}>
                  <Text style={styles.line}>
                    {on ? "☑" : "☐"} {p.name} <Text style={styles.muted}>{p.unit}</Text>
                  </Text>
                  <Text style={[styles.muted, { color: stockOf(p) <= 0 ? COLORS.danger : "#B26A00" }]}>
                    {stockOf(p) === null ? "" : `${t("Stock")}: ${stockOf(p)}`}
                    {remembered[p.id] && (sups || []).find((x) => x.id === remembered[p.id]) ? ` · ${(sups || []).find((x) => x.id === remembered[p.id]).name}` : ""}
                  </Text>
                </Pressable>
                {on ? <TextInput nativeID={`po-qty-${p.id}`} value={pick[p.id]} onChangeText={(v) => setPick((m) => ({ ...m, [p.id]: num(v) }))} keyboardType="numeric" selectTextOnFocus style={[styles.input, styles.qty]} /> : null}
              </View>
            );
          })
        ) : (
          <Text style={styles.muted} nativeID="po-none-low">✓ {t("No product is low on stock.")}</Text>
        )}
        <TextInput nativeID="po-search" value={q} onChangeText={setQ} placeholder={t("Add another product - name or code")} placeholderTextColor="#9AA096" style={styles.input} />
        {found.map((p) => (
          <Pressable key={p.id} nativeID={`po-add-${p.id}`} onPress={() => { setPick((m) => ({ ...m, [p.id]: "1" })); setQ(""); }} style={styles.pickRow}>
            <Text style={{ flex: 1 }}>＋ {p.name} <Text style={styles.muted}>{p.unit}</Text></Text>
            <Text style={styles.muted}>{stockOf(p) !== null ? `${t("Stock")}: ${stockOf(p)}` : ""}</Text>
          </Pressable>
        ))}
        {canAdd && sups.length ? (
          <View style={styles.row}>
            <Pressable nativeID="po-send" disabled={!!busy} onPress={() => make(true)} style={[styles.btn, styles.btnWa, busy && { opacity: 0.6 }]}>
              {busy === "make" ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]}>💬 {t("Send on WhatsApp")} ({items.length})</Text>}
            </Pressable>
            <Pressable nativeID="po-save" disabled={!!busy} onPress={() => make(false)} style={styles.btn}>
              <Text style={styles.btnText}>💾 {t("Save only")}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {open.length ? (
        <View style={styles.card} nativeID="po-open">
          <Text style={styles.h3}>⏳ {t("Waiting for goods")} ({open.length})</Text>
          {open.map((po) => (
            <View key={po.id} nativeID={`po-open-${po.id}`} style={styles.order}>
              <Text style={styles.line}>
                <Text style={{ fontWeight: "800" }}>{po.supplierName}</Text> · {niceDay(po.at)} · {po.items.length} {t("products")}
              </Text>
              {recv?.id === po.id ? (
                <>
                  {po.items.map((x) => (
                    <View key={x.listingId} style={styles.pickRow}>
                      <Text style={{ flex: 1 }}>{x.name} <Text style={styles.muted}>{x.unit} · {t("ordered")} {x.qty}</Text></Text>
                      <TextInput nativeID={`po-rqty-${po.id}-${x.listingId}`} value={recv.rows[x.listingId].qty} onChangeText={(v) => setRecv((r) => ({ ...r, rows: { ...r.rows, [x.listingId]: { ...r.rows[x.listingId], qty: num(v) } } }))} keyboardType="numeric" selectTextOnFocus style={[styles.input, styles.qty]} />
                      <TextInput nativeID={`po-rrate-${po.id}-${x.listingId}`} value={recv.rows[x.listingId].rate} onChangeText={(v) => setRecv((r) => ({ ...r, rows: { ...r.rows, [x.listingId]: { ...r.rows[x.listingId], rate: num(v) } } }))} keyboardType="numeric" placeholder={t("Rate ₹")} placeholderTextColor="#9AA096" style={[styles.input, styles.qty]} />
                    </View>
                  ))}
                  <Text style={styles.muted} nativeID={`po-rtotal-${po.id}`}>{t("Type how many came and the buy rate.")} {t("Total")}: {rs(po.items.reduce((a, x) => a + (Number(recv.rows[x.listingId]?.qty) || 0) * (Number(recv.rows[x.listingId]?.rate) || 0), 0))}</Text>
                  <View style={styles.row}>
                    <Pressable nativeID={`po-credit-${po.id}`} onPress={() => setRecv((r) => ({ ...r, credit: !r.credit }))} style={[styles.chip, recv.credit && styles.chipOn]}>
                      <Text style={[styles.chipText, recv.credit && { color: "#fff" }]}>📒 {t("Bought on credit")}</Text>
                    </Pressable>
                    {recv.credit ? <TextInput nativeID={`po-billno-${po.id}`} value={recv.billNo} onChangeText={(v) => setRecv((r) => ({ ...r, billNo: v }))} maxLength={40} placeholder={t("Supplier bill no. (optional)")} placeholderTextColor="#9AA096" style={[styles.input, { width: 200 }]} /> : null}
                  </View>
                  <View style={styles.row}>
                    <Pressable nativeID={`po-recv-save-${po.id}`} disabled={!!busy} onPress={() => receive(po)} style={[styles.btn, styles.btnSolid, busy && { opacity: 0.6 }]}>
                      {busy === po.id ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]}>📦 {t("Add to stock")}</Text>}
                    </Pressable>
                    <Pressable onPress={() => setRecv(null)} style={styles.btn}>
                      <Text style={styles.btnText}>{t("Close")}</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.muted}>{po.items.map((x) => `${x.name} × ${x.qty}`).join(", ")}</Text>
                  {canAdd ? (
                    <View style={styles.row}>
                      <Pressable nativeID={`po-recv-${po.id}`} onPress={() => openRecv(po)} style={[styles.btn, styles.btnSolid]}>
                        <Text style={[styles.btnText, { color: "#fff" }]}>✅ {t("Goods came")}</Text>
                      </Pressable>
                      <Pressable nativeID={`po-resend-${po.id}`} onPress={() => Linking.openURL(whatsappLink(purchaseOrderText(shop.shopName, po.items), po.supplierPhone))} style={styles.btn}>
                        <Text style={styles.btnText}>💬 {t("Send again")}</Text>
                      </Pressable>
                      <Pressable nativeID={`po-cancel-${po.id}`} onPress={() => cancel(po)} style={styles.btn}>
                        <Text style={[styles.btnText, { color: COLORS.danger }]}>{t("Cancel order")}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </>
              )}
            </View>
          ))}
        </View>
      ) : null}

      {closed.length ? (
        <View style={styles.card}>
          <Pressable nativeID="po-closed" onPress={() => setShowClosed(!showClosed)}>
            <Text style={styles.h3}>{showClosed ? "▾" : "▸"} {t("Past orders")} ({closed.length})</Text>
          </Pressable>
          {showClosed
            ? closed.map((po) => (
                <Text key={po.id} nativeID={`po-past-${po.id}`} style={styles.line}>
                  {po.status === "received" ? "✅" : "✖️"} {po.supplierName} · {niceDay(po.at)} · {po.status === "received" ? `${t("came")} ${niceDay(po.receivedAt)}: ${po.received.map((x) => `${x.name} × ${x.qty}`).join(", ")}` : t("Cancelled")}
                </Text>
              ))
            : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13 },
  warn: { color: "#B26A00", fontWeight: "700" },
  line: { color: COLORS.text },
  label: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  qty: { width: 80, textAlign: "center", fontWeight: "800" },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnWa: { backgroundColor: "#25D366", borderColor: "#25D366" },
  btnText: { color: COLORS.green, fontWeight: "800" },
  pickRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  order: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8, gap: 6 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "800", color: COLORS.text },
});
